import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { ensureDemoSeed } from './demo-seed';

async function main(): Promise<void> {
  if (env.useInMemoryDb) {
    throw new Error(
      'The seed command needs a persistent MONGODB_URI. The in-memory database resets when the process exits.',
    );
  }
  await connectDatabase();
  const result = await ensureDemoSeed();
  logger.info(
    { created: result.created, summary: result.summary },
    result.created ? 'Demo seed complete' : 'Demo data already exists; use SEED_FORCE=true to replace it',
  );
  await disconnectDatabase();
}

main()
  .then(() => process.exit(0))
  .catch(async (error) => {
    logger.error({ err: error }, 'Seed failed');
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  });
