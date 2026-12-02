import crypto from 'node:crypto';
import { env } from '../../config/env';

export function randomToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hmac(value: string, secret = env.JWT_ACCESS_SECRET): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function hashToken(token: string): string {
  return hmac(`refresh:${token}`);
}

export function hashIp(ip: string | undefined): string | null {
  if (!ip) return null;
  return hmac(`ip:${ip}`).slice(0, 32);
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

export function signMediaUrl(mediaId: string, variant: 'public' | 'thumbnail' | 'original', expiresAt: number): string {
  const payload = `${mediaId}:${variant}:${expiresAt}`;
  return crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(`media:${payload}`).digest('base64url');
}

export function verifyMediaSignature(
  mediaId: string,
  variant: 'public' | 'thumbnail' | 'original',
  expiresAt: number,
  signature: string,
): boolean {
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 < Date.now()) return false;
  const expected = signMediaUrl(mediaId, variant, expiresAt);
  return constantTimeEqual(expected, signature);
}

export function buildSignedMediaUrl(mediaId: string, variant: 'public' | 'thumbnail' | 'original', ttlSeconds = 600): string {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const signature = signMediaUrl(mediaId, variant, expiresAt);
  const base = env.API_PUBLIC_URL.replace(/\/$/, '');
  return `${base}/api/v1/media/${mediaId}/file?variant=${variant}&exp=${expiresAt}&sig=${signature}`;
}

export function publicMediaUrl(mediaId: string): string {
  const base = (env.PUBLIC_MEDIA_BASE_URL || env.API_PUBLIC_URL).replace(/\/$/, '');
  return `${base}/api/v1/media/${mediaId}/public`;
}
