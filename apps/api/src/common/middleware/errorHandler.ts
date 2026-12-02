import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { logger } from '../../config/logger';
import { env } from '../../config/env';
import { AppError } from '../errors/AppError';
import { requestMeta } from '../utils/response';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `No route matches ${req.method} ${req.path}.`,
    },
    meta: requestMeta(req),
  });
}

function zodDetails(error: ZodError): Array<{ field?: string; message: string; code?: string }> {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || undefined,
    message: issue.message,
    code: issue.code,
  }));
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred.';
  let details: Array<{ field?: string; message: string; code?: string }> | undefined;

  if (error instanceof AppError) {
    statusCode = error.statusCode;
    code = error.code;
    message = error.message;
    details = error.details;
  } else if (error instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Please check the submitted fields.';
    details = zodDetails(error);
  } else if (error instanceof MulterError) {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'The uploaded file is too large.'
        : 'The upload could not be processed. Please check the file and try again.';
  } else if (error instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'The submitted data is invalid.';
    details = Object.values(error.errors).map((item) => ({ field: item.path, message: item.message }));
  } else if (error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = 'The provided identifier is invalid.';
  } else if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    message = 'A record with these details already exists.';
  } else if (typeof error === 'object' && error !== null && 'type' in error && (error as { type?: string }).type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'The request body is not valid JSON.';
  }

  const isServerError = statusCode >= 500;
  if (isServerError) {
    logger.error(
      {
        err: error,
        requestId: req.id,
        method: req.method,
        path: req.path,
        userId: req.user?.id,
      },
      'Unhandled request error',
    );
  } else {
    logger.info(
      {
        requestId: req.id,
        method: req.method,
        path: req.path,
        statusCode,
        code,
      },
      'Request rejected',
    );
  }

  if (isServerError) {
    // Never expose internal exception details to clients. The full error is
    // written to the server log above and correlated by request ID.
    details = undefined;
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
    meta: requestMeta(req),
  });
}
