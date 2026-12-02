import { env } from '../config/env';
import { logger } from '../config/logger';
import { isRedisAvailable } from '../config/redis';
import { runRetentionCleanup, runSlaCheck, runVerificationWindowCheck } from '../jobs/sla.job';

let timers: NodeJS.Timeout[] = [];
let running = false;

async function safeRun(name: string, task: () => Promise<unknown>): Promise<void> {
  if (running) return;
  running = true;
  try {
    await task();
  } catch (error) {
    logger.error({ err: error, job: name }, 'Scheduled job failed');
  } finally {
    running = false;
  }
}

export function startScheduler(): void {
  if (!env.START_SCHEDULER || env.isTest) return;
  if (isRedisAvailable()) {
    logger.info('Redis queue available; repeatable jobs are handled by the worker process.');
    return;
  }
  if (timers.length > 0) return;
  logger.info('Starting in-process scheduler (SLA, verification windows, retention)');

  // Run once shortly after startup, then on an interval.
  const initial = setTimeout(() => {
    void safeRun('sla.check', () => runSlaCheck());
    void safeRun('verification.window', () => runVerificationWindowCheck());
  }, 10_000);
  initial.unref();

  const slaTimer = setInterval(() => void safeRun('sla.check', () => runSlaCheck()), 60_000);
  const verificationTimer = setInterval(
    () => void safeRun('verification.window', () => runVerificationWindowCheck()),
    15 * 60_000,
  );
  const retentionTimer = setInterval(() => void safeRun('data.retention', () => runRetentionCleanup()), 24 * 60 * 60_000);
  slaTimer.unref();
  verificationTimer.unref();
  retentionTimer.unref();
  timers = [slaTimer, verificationTimer, retentionTimer];
}

export function stopScheduler(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
}
