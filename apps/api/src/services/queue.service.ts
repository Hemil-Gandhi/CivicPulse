import { Queue, type JobsOptions } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { isRedisAvailable } from '../config/redis';
import { runJob } from '../jobs/handlers';

let queue: Queue | null = null;

function connectionOptions(): Record<string, unknown> {
  if (!env.REDIS_URL) return {};
  const url = new URL(env.REDIS_URL);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password || undefined,
    db: Number(url.pathname.replace('/', '') || 0),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}

export function getQueue(): Queue | null {
  return queue;
}

export async function initQueue(): Promise<Queue | null> {
  if (!isRedisAvailable() || !env.REDIS_URL) {
    logger.info('Queue disabled (no Redis); jobs run in-process.');
    return null;
  }
  if (!queue) {
    queue = new Queue('civicpulse-jobs', { connection: connectionOptions() as never });
  }
  return queue;
}

export async function enqueueJob(
  name: string,
  data: Record<string, unknown>,
  options: JobsOptions = {},
): Promise<void> {
  if (queue) {
    try {
      await queue.add(name, data, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 200,
        removeOnFail: 500,
        ...options,
      });
      return;
    } catch (error) {
      logger.warn({ err: error, name }, 'Queue enqueue failed; running in-process');
    }
  }
  setImmediate(() => {
    runJob(name, data).catch((error) => logger.error({ err: error, name }, 'In-process job failed'));
  });
}

export async function scheduleRepeatableJobs(): Promise<void> {
  if (!queue) return;
  await queue.add('sla.check', {}, { repeat: { every: 60_000 }, jobId: 'sla-check' });
  await queue.add('verification.window', {}, { repeat: { every: 15 * 60_000 }, jobId: 'verification-window' });
  await queue.add('data.retention', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'data-retention' });
  logger.info('Repeatable background jobs scheduled');
}

export async function closeQueue(): Promise<void> {
  if (queue) {
    await queue.close();
    queue = null;
  }
}
