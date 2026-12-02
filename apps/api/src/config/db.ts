import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from './env';
import { logger } from './logger';

let memoryServer: MongoMemoryServer | null = null;

export const isInMemoryDatabase = (): boolean => Boolean(memoryServer);

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);

  let uri = env.MONGODB_URI;
  if (env.useInMemoryDb) {
    logger.warn('Starting in-memory MongoDB (development only). Data resets when the API restarts.');
    memoryServer = await MongoMemoryServer.create({ instance: { dbName: 'civicpulse' } });
    uri = memoryServer.getUri();
  }

  if (!uri) throw new Error('No database URI configured.');

  mongoose.connection.on('connected', () => logger.info('MongoDB connected'));
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('error', (error) => logger.error({ err: error }, 'MongoDB connection error'));

  await mongoose.connect(uri, {
    autoIndex: env.SYNC_INDEXES,
    serverSelectionTimeoutMS: 15_000,
    maxPoolSize: env.isProduction ? 25 : 10,
  });

  if (env.SYNC_INDEXES) {
    // Ensure unique and geospatial indexes exist before serving traffic.
    const models = Object.values(mongoose.models);
    for (const model of models) {
      try {
        await model.syncIndexes();
      } catch (error) {
        logger.warn({ err: error, model: model.modelName }, 'Index sync failed for model');
      }
    }
    logger.info({ models: models.length }, 'Database indexes synchronised');
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export async function databaseReady(): Promise<boolean> {
  return mongoose.connection.readyState === 1;
}
