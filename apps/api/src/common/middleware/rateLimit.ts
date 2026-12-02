import type { NextFunction, Request, Response } from 'express';
import type { Store, Options } from 'express-rate-limit';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env';
import { getRedis, isRedisAvailable } from '../../config/redis';
import { requestMeta } from '../utils/response';

interface MemoryEntry {
  totalHits: number;
  resetTime: number;
}

/**
 * Redis-backed rate limiting with a per-process fallback. This keeps local
 * development working without Redis while allowing shared limits in a
 * multi-instance deployment.
 */
class HybridStore implements Store {
  private readonly memory = new Map<string, MemoryEntry>();
  private windowMs = 60_000;
  prefix = 'civicpulse:rl:';

  constructor(scope: string) {
    this.prefix = `civicpulse:rl:${scope}:`;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private memoryIncrement(key: string): { totalHits: number; resetTime: Date } {
    const now = Date.now();
    const existing = this.memory.get(key);
    if (!existing || existing.resetTime <= now) {
      const entry = { totalHits: 1, resetTime: now + this.windowMs };
      this.memory.set(key, entry);
      return { totalHits: 1, resetTime: new Date(entry.resetTime) };
    }
    existing.totalHits += 1;
    return { totalHits: existing.totalHits, resetTime: new Date(existing.resetTime) };
  }

  async increment(key: string): Promise<{ totalHits: number; resetTime: Date }> {
    const redis = getRedis();
    if (!redis || !isRedisAvailable()) return this.memoryIncrement(key);
    try {
      const redisKey = `${this.prefix}${key}`;
      const results = await redis.multi().incr(redisKey).pttl(redisKey).exec();
      const totalHits = Number(results?.[0]?.[1] ?? 1);
      let ttl = Number(results?.[1]?.[1] ?? -1);
      if (ttl < 0) {
        await redis.pexpire(redisKey, this.windowMs);
        ttl = this.windowMs;
      }
      return { totalHits, resetTime: new Date(Date.now() + ttl) };
    } catch {
      return this.memoryIncrement(key);
    }
  }

  async decrement(key: string): Promise<void> {
    const redis = getRedis();
    if (redis && isRedisAvailable()) {
      await redis.decr(`${this.prefix}${key}`).catch(() => undefined);
      return;
    }
    const existing = this.memory.get(key);
    if (existing && existing.totalHits > 0) existing.totalHits -= 1;
  }

  async resetKey(key: string): Promise<void> {
    const redis = getRedis();
    if (redis && isRedisAvailable()) {
      await redis.del(`${this.prefix}${key}`).catch(() => undefined);
    }
    this.memory.delete(key);
  }

  async shutdown(): Promise<void> {
    this.memory.clear();
  }
}

function userOrIpKey(req: Request): string {
  if (req.user?.id) return `user:${req.user.id}`;
  return `ip:${req.ip ?? '0.0.0.0'}`;
}

const disabled = () => env.RATE_LIMIT_DISABLED;

function handler(req: Request, res: Response): void {
  res.status(429).json({
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a moment and try again.',
    },
    meta: requestMeta(req),
  });
}

const baseOptions = {
  standardHeaders: 'draft-7' as const,
  legacyHeaders: false,
  handler,
  skip: disabled,
};

export const globalLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  limit: 800,
  store: new HybridStore('global'),
  keyGenerator: userOrIpKey,
  skip: (req) => disabled() || req.path === '/health' || req.path === '/health/ready',
});

export const authLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  store: new HybridStore('auth'),
  keyGenerator: userOrIpKey,
});

export const registerLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  limit: 10,
  store: new HybridStore('register'),
  keyGenerator: userOrIpKey,
});

export const reportLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  limit: 12,
  store: new HybridStore('report'),
  keyGenerator: userOrIpKey,
});

export const observationLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  limit: 40,
  store: new HybridStore('observation'),
  keyGenerator: userOrIpKey,
});

export const uploadLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  limit: 50,
  store: new HybridStore('upload'),
  keyGenerator: userOrIpKey,
});

export const contentReportLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  limit: 20,
  store: new HybridStore('content-report'),
  keyGenerator: userOrIpKey,
});

export const passwordResetLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  limit: 8,
  store: new HybridStore('password-reset'),
  keyGenerator: userOrIpKey,
});
