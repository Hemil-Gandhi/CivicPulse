import argon2 from 'argon2';
import { env } from '../../config/env';
import { ConflictError, ForbiddenError, NotConfiguredError, NotFoundError, UnauthorizedError, ValidationError } from '../../common/errors/AppError';
import { hashIp, hashToken, randomToken, sha256 } from '../../common/utils/crypto';
import { User, City, RefreshToken, ConsentRecord, Follow, Notification } from '../../models';
import type { AuthResponse, SessionUser } from '@civicpulse/contracts';
import { toSessionUser } from '../users/user.mapper';
import {
  issueRefreshToken,
  revokeAllRefreshTokens,
  revokeRefreshFamily,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
  type IssuedRefreshToken,
} from './token.service';
import { passwordResetEmail, sendMail } from '../../services/mailer.service';
import { recordSystemAudit } from '../../services/audit.service';
import { logger } from '../../config/logger';

const ARGON_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export interface SessionContext {
  ip?: string;
  userAgent?: string;
}

function sessionContext(context: SessionContext): { ipHash: string | null; userAgentHash: string | null } {
  return {
    ipHash: hashIp(context.ip),
    userAgentHash: context.userAgent ? sha256(context.userAgent).slice(0, 32) : null,
  };
}

async function buildAuthResponse(
  user: unknown,
  refresh: IssuedRefreshToken,
  cityName?: string | null,
): Promise<AuthResponse> {
  const record = user as { _id?: unknown; roles?: string[]; cityId?: unknown };
  const accessToken = signAccessToken({
    userId: String(record._id),
    familyId: refresh.familyId,
    roles: (record.roles ?? ['citizen']) as AuthResponse['user']['roles'],
    cityId: String(record.cityId),
  });
  return {
    user: toSessionUser(user, cityName),
    accessToken,
    accessTokenExpiresIn: env.accessTokenTtlSeconds,
    csrfToken: refresh.csrfToken,
  };
}

async function cityForUser(cityId: unknown): Promise<string | null> {
  const city = await City.findById(cityId).select('name').lean();
  return city?.name ?? null;
}

export async function registerUser(input: {
  displayName: string;
  email: string;
  password: string;
  preferredLanguage: 'en' | 'gu' | 'hi';
  citySlug?: string;
  consentVersion: string;
}, context: SessionContext): Promise<{ auth: AuthResponse; refresh: IssuedRefreshToken }> {
  const city = await City.findOne({ slug: input.citySlug ?? env.DEFAULT_CITY_SLUG, isActive: true });
  if (!city) throw new ValidationError('The selected city is not available.');

  const existing = await User.findOne({ email: input.email }).select('_id').lean();
  if (existing) throw new ConflictError('An account with this email already exists.', 'EMAIL_IN_USE');

  const passwordHash = await argon2.hash(input.password, ARGON_OPTIONS);
  const user = await User.create({
    displayName: input.displayName,
    email: input.email,
    passwordHash,
    roles: ['citizen'],
    cityId: city._id,
    preferredLanguage: input.preferredLanguage,
    consentVersion: input.consentVersion,
    consentedAt: new Date(),
    isVerified: false,
    isActive: true,
    avatarColor: ['#0F766E', '#B45309', '#1D4ED8', '#7C3AED', '#BE123C'][Math.floor(Math.random() * 5)],
  });

  await ConsentRecord.create({
    userId: user._id,
    cityId: city._id,
    type: 'privacy_notice',
    version: input.consentVersion,
    accepted: true,
    acceptedAt: new Date(),
    ipHash: hashIp(context.ip),
  });

  const refresh = await issueRefreshToken({
    userId: String(user._id),
    ...sessionContext(context),
  });
  const auth = await buildAuthResponse(user.toObject(), refresh, city.name);
  return { auth, refresh };
}

export async function loginUser(
  input: { email: string; password: string },
  context: SessionContext,
): Promise<{ auth: AuthResponse; refresh: IssuedRefreshToken }> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  if (!user) {
    // Perform a dummy hash to reduce timing-based account enumeration.
    await argon2.hash('dummy-password-value', ARGON_OPTIONS).catch(() => undefined);
    throw new UnauthorizedError('Email or password is incorrect.');
  }
  if (!user.isActive) throw new ForbiddenError('This account has been deactivated. Contact your administrator.');

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new ForbiddenError('Too many failed attempts. Please try again later.');
  }

  const valid = await argon2.verify(user.passwordHash, input.password).catch(() => false);
  if (!valid) {
    user.failedLoginAttempts = (user.failedLoginAttempts ?? 0) + 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      user.failedLoginAttempts = 0;
    }
    await user.save();
    throw new UnauthorizedError('Email or password is incorrect.');
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  user.lastActiveAt = new Date();
  await user.save();

  const cityName = await cityForUser(user.cityId);
  const refresh = await issueRefreshToken({
    userId: String(user._id),
    ...sessionContext(context),
  });
  const auth = await buildAuthResponse(user.toObject(), refresh, cityName);
  return { auth, refresh };
}

export async function refreshSession(
  token: string,
  context: SessionContext,
): Promise<{ auth: AuthResponse; refresh: IssuedRefreshToken }> {
  const rotated = await rotateRefreshToken(token, sessionContext(context));
  const user = await User.findById(rotated.userId);
  if (!user || !user.isActive) {
    await revokeRefreshFamily(rotated.familyId);
    throw new UnauthorizedError('Your account is not active. Please contact support.');
  }
  const cityName = await cityForUser(user.cityId);
  const auth = await buildAuthResponse(user.toObject(), rotated, cityName);
  return { auth, refresh: rotated };
}

export async function logoutSession(token: string | undefined): Promise<void> {
  if (token) await revokeRefreshToken(token);
}

export async function logoutEverywhere(userId: string): Promise<void> {
  await revokeAllRefreshTokens(userId);
}

export async function getProfile(userId: string): Promise<SessionUser> {
  const user = await User.findById(userId).lean();
  if (!user) throw new NotFoundError('User');
  const city = await City.findById(user.cityId).select('name').lean();
  return toSessionUser(user, city?.name);
}

export async function updateProfile(
  userId: string,
  input: {
    displayName?: string;
    preferredLanguage?: 'en' | 'gu' | 'hi';
    notificationPreferences?: { inApp?: boolean; email?: boolean; push?: boolean };
  },
): Promise<SessionUser> {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User');
  if (input.displayName !== undefined) user.displayName = input.displayName;
  if (input.preferredLanguage !== undefined) user.preferredLanguage = input.preferredLanguage;
  if (input.notificationPreferences) {
    const current = user.notificationPreferences ?? { inApp: true, email: false, push: false };
    user.notificationPreferences = {
      inApp: input.notificationPreferences.inApp ?? current.inApp,
      email: input.notificationPreferences.email ?? current.email,
      push: input.notificationPreferences.push ?? current.push,
    };
  }
  await user.save();
  return getProfile(userId);
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new NotFoundError('User');
  const valid = await argon2.verify(user.passwordHash, input.currentPassword).catch(() => false);
  if (!valid) throw new UnauthorizedError('Your current password is incorrect.');
  user.passwordHash = await argon2.hash(input.newPassword, ARGON_OPTIONS);
  await user.save();
  await revokeAllRefreshTokens(userId);
}

export async function requestPasswordReset(
  email: string,
  context: SessionContext,
): Promise<{ devResetUrl?: string }> {
  const user = await User.findOne({ email, isActive: true }).select('+passwordResetTokenHash +passwordResetExpiresAt');
  if (!user) return {};
  const token = randomToken(40);
  user.passwordResetTokenHash = hashToken(`reset:${token}`);
  user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();

  const resetUrl = `${env.webOrigins[0] ?? 'http://localhost:4200'}/auth/reset-password?token=${encodeURIComponent(token)}`;
  if (user.email) {
    await sendMail({ ...passwordResetEmail({ displayName: user.displayName, resetUrl, expiresMinutes: 30 }), to: user.email });
  }
  logger.info({ userId: String(user._id), ipHash: hashIp(context.ip) }, 'Password reset requested');
  return !env.isProduction && env.DEMO_MODE ? { devResetUrl: resetUrl } : {};
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const tokenHash = hashToken(`reset:${token}`);
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');
  if (!user) throw new ValidationError('This password reset link is invalid or has expired.');
  user.passwordHash = await argon2.hash(password, ARGON_OPTIONS);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  await user.save();
  await revokeAllRefreshTokens(String(user._id));
  await recordSystemAudit({
    action: 'auth.password_reset',
    resourceType: 'User',
    resourceId: String(user._id),
    cityId: String(user.cityId),
    afterSummary: { method: 'reset_token' },
  });
}

export async function listSessions(userId: string, currentFamilyId: string): Promise<Array<Record<string, unknown>>> {
  const tokens = await RefreshToken.find({ userId, revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 })
    .lean();
  return tokens.map((token) => ({
    familyId: token.familyId,
    createdAt: token.createdAt,
    lastUsedAt: token.lastUsedAt,
    expiresAt: token.expiresAt,
    current: token.familyId === currentFamilyId,
  }));
}

export async function revokeSession(userId: string, familyId: string): Promise<void> {
  const session = await RefreshToken.findOne({ userId, familyId }).select('_id').lean();
  if (!session) throw new NotFoundError('Session');
  await revokeRefreshFamily(familyId);
}

export async function deleteAccount(userId: string, context: SessionContext): Promise<void> {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User');
  const cityId = String(user.cityId);
  await revokeAllRefreshTokens(userId);
  await Follow.deleteMany({ userId });
  await Notification.deleteMany({ userId });
  user.displayName = 'Deleted resident';
  user.email = null;
  user.phone = null;
  user.passwordHash = await argon2.hash(randomToken(32), ARGON_OPTIONS);
  user.roles = ['citizen'];
  user.isActive = false;
  user.isVerified = false;
  user.anonymizedAt = new Date();
  user.notificationPreferences = { inApp: false, email: false, push: false };
  await user.save();
  await recordSystemAudit({
    action: 'account.deleted',
    resourceType: 'User',
    resourceId: userId,
    cityId,
    afterSummary: { anonymized: true, ipHash: hashIp(context.ip) },
  });
}

export async function requestOtp(): Promise<never> {
  throw new NotConfiguredError(
    'Phone OTP sign-in is not configured on this deployment. Use email and password, or contact the city administrator.',
  );
}

export async function recordConsent(userId: string, version: string, type: 'privacy_notice' | 'terms_of_use', context: SessionContext): Promise<void> {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User');
  user.consentVersion = version;
  user.consentedAt = new Date();
  await user.save();
  await ConsentRecord.create({
    userId,
    cityId: user.cityId,
    type,
    version,
    accepted: true,
    acceptedAt: new Date(),
    ipHash: hashIp(context.ip),
  });
}
