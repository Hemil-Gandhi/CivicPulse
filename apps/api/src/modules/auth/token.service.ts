import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Role } from '@civicpulse/contracts';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../common/errors/AppError';
import { hashToken, randomToken } from '../../common/utils/crypto';
import { RefreshToken } from '../../models';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  roles: Role[];
  cityId: string;
  type: 'access';
  iat?: number;
  exp?: number;
}

export function signAccessToken(input: {
  userId: string;
  familyId: string;
  roles: Role[];
  cityId: string;
}): string {
  return jwt.sign(
    {
      sub: input.userId,
      sid: input.familyId,
      roles: input.roles,
      cityId: input.cityId,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: env.accessTokenTtlSeconds,
      issuer: 'civicpulse',
      audience: 'civicpulse-api',
    },
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: 'civicpulse',
      audience: 'civicpulse-api',
    });
    if (typeof payload === 'string' || payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new UnauthorizedError('Your session is invalid. Please sign in again.');
    }
    return payload as unknown as AccessTokenPayload;
  } catch (error) {
    if (error instanceof UnauthorizedError) throw error;
    throw new UnauthorizedError('Your session has expired. Please sign in again.');
  }
}

export interface IssuedRefreshToken {
  token: string;
  csrfToken: string;
  expiresAt: Date;
  familyId: string;
}

export async function issueRefreshToken(input: {
  userId: string;
  familyId?: string;
  ipHash?: string | null;
  userAgentHash?: string | null;
}): Promise<IssuedRefreshToken> {
  const token = randomToken(48);
  const familyId = input.familyId ?? crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlMs);
  await RefreshToken.create({
    userId: input.userId,
    tokenHash: hashToken(token),
    familyId,
    expiresAt,
    ipHash: input.ipHash ?? null,
    userAgentHash: input.userAgentHash ?? null,
    lastUsedAt: new Date(),
  });
  return { token, csrfToken: randomToken(24), expiresAt, familyId };
}

export async function rotateRefreshToken(
  token: string,
  context: { ipHash?: string | null; userAgentHash?: string | null },
): Promise<IssuedRefreshToken & { userId: string }> {
  const tokenHash = hashToken(token);
  const existing = await RefreshToken.findOne({ tokenHash });
  if (!existing) throw new UnauthorizedError('Your session is invalid. Please sign in again.');

  if (existing.revokedAt) {
    // Re-use of a rotated token indicates possible theft. Revoke the family.
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw new UnauthorizedError('Your session was revoked for security reasons. Please sign in again.');
  }
  if (existing.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError('Your session has expired. Please sign in again.');
  }

  const issued = await issueRefreshToken({
    userId: String(existing.userId),
    familyId: existing.familyId,
    ipHash: context.ipHash,
    userAgentHash: context.userAgentHash,
  });

  existing.revokedAt = new Date();
  existing.replacedByTokenHash = hashToken(issued.token);
  existing.lastUsedAt = new Date();
  await existing.save();

  return { ...issued, userId: String(existing.userId) };
}

export async function revokeRefreshToken(token: string): Promise<void> {
  await RefreshToken.updateOne({ tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeRefreshFamily(familyId: string): Promise<void> {
  await RefreshToken.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export function refreshCookieOptions(): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    maxAge: env.refreshTokenTtlMs,
  };
}

export function csrfCookieOptions(): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: env.refreshTokenTtlMs,
  };
}

export const REFRESH_COOKIE = 'cp_refresh';
export const CSRF_COOKIE = 'cp_csrf';
