import { Redis } from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redis: Redis | null = null;
let redisAvailable = false;

export function getRedis(): Redis | null {
  return redis;
}

export function isRedisAvailable(): boolean {
  return redisAvailable;
}

export async function connectRedis(): Promise<boolean> {
  if (!env.REDIS_URL) {
    logger.info('No REDIS_URL configured; using in-process background scheduler.');
    return false;
  }

  redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    lazyConnect: true,
    retryStrategy: (times) => (times > 3 ? null : Math.min(times * 250, 2000)),
  });
  redis.on('error', (error) => {
    if (redisAvailable) logger.warn({ err: error }, 'Redis error');
  });

  try {
    await redis.connect();
    await redis.ping();
    redisAvailable = true;
    logger.info('Redis connected');
  } catch (error) {
    logger.warn({ err: error }, 'Redis unavailable; using in-process scheduler and rate-limit memory store.');
    redisAvailable = false;
    redis.disconnect();
    redis = null;
  }
  return redisAvailable;
}

export async function disconnectRedis(): Promise<void> {
  if (redis) {
    await redis.quit().catch(() => redis?.disconnect());
    redis = null;
    redisAvailable = false;
  }
}

export async function redisReady(): Promise<boolean> {
  if (!redis || !redisAvailable) return false;
  try {
    await redis.ping();
    return true;
  } catch {
    return false;
  }
}
