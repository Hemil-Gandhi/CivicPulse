import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env';
import { ForbiddenError } from '../errors/AppError';
import { constantTimeEqual } from '../utils/crypto';

/**
 * Verifies the Origin header for browser cookie flows. Combined with SameSite
 * cookies and the double-submit CSRF token, this blocks cross-site requests.
 */
export function verifyOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.header('origin');
  if (origin && !env.webOrigins.includes(origin)) {
    next(new ForbiddenError('This request origin is not allowed.'));
    return;
  }
  next();
}

export function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
  const csrfCookie = req.cookies?.['cp_csrf'] as string | undefined;
  // If no cookie session exists there is nothing to protect; the handler will
  // return a normal 401. When a session exists, require the double-submit token.
  if (!csrfCookie) {
    next();
    return;
  }
  const header = req.header('x-csrf-token');
  if (!header || !constantTimeEqual(header, csrfCookie)) {
    next(new ForbiddenError('Your security token is missing or invalid. Please refresh the page and try again.'));
    return;
  }
  next();
}
