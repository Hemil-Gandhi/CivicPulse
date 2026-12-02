import type { IncomingMessage, ServerResponse } from 'node:http';
import mongoose from 'mongoose';
import { connectDatabase } from '../apps/api/src/config/db';
import { createApp } from '../apps/api/src/app';

// Vercel may reuse a warm function instance for several requests, so the
// Express app and the Mongoose connection are created once per instance.
const app = createApp();

type DatabaseGlobal = typeof globalThis & {
  __civicpulseDatabase?: Promise<void>;
};

const databaseGlobal = globalThis as DatabaseGlobal;

async function ensureDatabase(): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (mongoose.connection.readyState === 1) return;
    if (!databaseGlobal.__civicpulseDatabase) {
      databaseGlobal.__civicpulseDatabase = connectDatabase().catch((error) => {
        databaseGlobal.__civicpulseDatabase = undefined;
        throw error;
      });
    }
    await databaseGlobal.__civicpulseDatabase;
    if (mongoose.connection.readyState === 1) return;
    // A previously resolved promise can outlive a dropped connection. Clear it
    // and reconnect once instead of serving requests with a dead client.
    databaseGlobal.__civicpulseDatabase = undefined;
  }
  throw new Error('The database connection could not be established.');
}

mongoose.connection.on('disconnected', () => {
  databaseGlobal.__civicpulseDatabase = undefined;
});

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    await ensureDatabase();
    app(request, response);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('CivicPulse serverless request failed', error);
    if (!response.headersSent) {
      response.statusCode = 503;
      response.setHeader('content-type', 'application/json; charset=utf-8');
      response.end(
        JSON.stringify({
          success: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'The service could not reach its database. Please try again shortly.',
          },
        }),
      );
    } else if (!response.writableEnded) {
      response.end();
    }
  }
}
