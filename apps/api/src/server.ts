import http from 'node:http';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectDatabase, disconnectDatabase } from './config/db';
import { connectRedis, disconnectRedis } from './config/redis';
import { createApp } from './app';
import { closeQueue, initQueue, scheduleRepeatableJobs } from './services/queue.service';
import { startScheduler, stopScheduler } from './services/scheduler.service';
import { closeSocket, initSocket } from './services/socket.service';

let shuttingDown = false;

async function bootstrap(): Promise<void> {
  await connectRedis();
  await connectDatabase();
  await initQueue();
  await scheduleRepeatableJobs();

  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  startScheduler();

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(env.PORT, () => {
      server.off('error', reject);
      logger.info(
        {
          port: env.PORT,
          environment: env.NODE_ENV,
          demoMode: env.DEMO_MODE,
          docs: `${env.API_PUBLIC_URL}/api/v1/docs`,
        },
        'CivicPulse API listening',
      );
      resolve();
    });
  });

  if (env.SEED_DEMO_DATA && env.DEMO_MODE && !env.isProduction) {
    // Seeding is idempotent and never runs in production. It is intentionally
    // deferred so health checks respond while demonstration data is prepared.
    void import('./seed/demo-seed')
      .then(async ({ ensureDemoSeed }) => {
        const result = await ensureDemoSeed();
        if (result.created) {
          logger.info({ summary: result.summary }, 'Synthetic demonstration data seeded');
        }
      })
      .catch((error) => logger.warn({ err: error }, 'Demo seed skipped or failed'));
  }

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down CivicPulse API');
    stopScheduler();
    await closeSocket();
    await closeQueue();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      setTimeout(() => resolve(), 10_000).unref();
    });
    await disconnectRedis();
    await disconnectDatabase();
    logger.info('Shutdown complete');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'Unhandled promise rejection');
  });
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    void shutdown('uncaughtException');
  });
}

bootstrap().catch((error) => {
  logger.fatal({ err: error }, 'API failed to start');
  process.exit(1);
});
