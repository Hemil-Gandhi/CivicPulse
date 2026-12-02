import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError, ForbiddenError } from '../errors/AppError';
import { verifyAccessToken } from '../../modules/auth/token.service';
import { User } from '../../models';
import { permissionsForRoles } from '../../domain/permissions';
import type { Role } from '@civicpulse/contracts';
import type { AuthUser } from '../../types/express';

function extractBearer(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

async function loadAuthUser(req: Request): Promise<AuthUser> {
  const token = extractBearer(req);
  if (!token) throw new UnauthorizedError();
  const payload = verifyAccessToken(token);
  const user = await User.findById(payload.sub).lean();
  if (!user || !user.isActive) throw new UnauthorizedError('Your account is not active. Please contact support.');
  const roles = (user.roles ?? ['citizen']) as Role[];
  return {
    id: String(user._id),
    displayName: user.displayName,
    email: user.email ?? null,
    phone: user.phone ?? null,
    roles,
    cityId: String(user.cityId),
    departmentIds: (user.departmentIds ?? []).map(String),
    wardIds: (user.wardIds ?? []).map(String),
    permissions: permissionsForRoles(roles),
    preferredLanguage: (user.preferredLanguage ?? 'en') as 'en' | 'gu' | 'hi',
    isVerified: Boolean(user.isVerified),
    notificationPreferences: {
      inApp: user.notificationPreferences?.inApp ?? true,
      email: user.notificationPreferences?.email ?? false,
      push: user.notificationPreferences?.push ?? false,
    },
    sessionFamilyId: payload.sid,
  };
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = await loadAuthUser(req);
    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (!extractBearer(req)) {
      next();
      return;
    }
    req.user = await loadAuthUser(req);
    next();
  } catch {
    // Public endpoints remain usable with an invalid/expired token.
    next();
  }
}

export function requirePermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!permissions.every((permission) => req.user?.permissions.includes(permission))) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}

export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!permissions.some((permission) => req.user?.permissions.includes(permission))) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!req.user.roles.some((role) => roles.includes(role))) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}
