import { Worker } from 'bullmq';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectDatabase, disconnectDatabase } from './config/db';
import { connectRedis, disconnectRedis } from './config/redis';
import { runJob } from './jobs/handlers';

function connectionOptions(): Record<string, unknown> {
  const url = new URL(env.REDIS_URL!);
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

async function main(): Promise<void> {
  if (!env.REDIS_URL) {
    logger.warn('Worker requires REDIS_URL. The API falls back to an in-process scheduler when Redis is absent.');
    process.exit(0);
  }
  await connectRedis();
  await connectDatabase();

  const worker = new Worker(
    'civicpulse-jobs',
    async (job) => {
      logger.info({ jobId: job.id, name: job.name, attempt: job.attemptsMade + 1 }, 'Job started');
      await runJob(job.name, job.data as Record<string, unknown>);
    },
    {
      connection: connectionOptions() as never,
      concurrency: 5,
      lockDuration: 60_000,
    },
  );

  worker.on('completed', (job) => logger.info({ jobId: job.id, name: job.name }, 'Job completed'));
  worker.on('failed', (job, error) =>
    logger.error({ err: error, jobId: job?.id, name: job?.name }, 'Job failed'),
  );
  worker.on('error', (error) => logger.error({ err: error }, 'Worker error'));

  logger.info('CivicPulse worker started');

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down worker');
    await worker.close();
    await disconnectRedis();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ err: error }, 'Worker failed to start');
  process.exit(1);
});
