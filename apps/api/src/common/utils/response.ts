import type { Request, Response } from 'express';
import type { ApiMeta } from '@civicpulse/contracts';

export function requestMeta(req: Request, extra: Partial<ApiMeta> = {}): ApiMeta {
  return { requestId: String(req.id ?? req.headers['x-request-id'] ?? 'unknown'), ...extra };
}

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  options: { status?: number; meta?: Partial<ApiMeta> } = {},
): Response {
  return res.status(options.status ?? 200).json({
    success: true,
    data,
    meta: requestMeta(req, options.meta),
  });
}

export function sendCreated<T>(req: Request, res: Response, data: T, meta: Partial<ApiMeta> = {}): Response {
  return sendSuccess(req, res, data, { status: 201, meta });
}

export function sendNoContent(res: Response): Response {
  return res.status(204).end();
}
