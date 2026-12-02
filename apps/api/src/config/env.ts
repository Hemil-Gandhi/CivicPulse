import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load the environment file from the API package, the monorepo root, or the
// process cwd. Environment-specific files (for example .env.production) are
// read first so their values win over the generic development .env.
const nodeEnv = process.env.NODE_ENV ?? 'development';
const searchDirs = [
  process.cwd(),
  path.resolve(process.cwd(), '../..'),
  path.resolve(__dirname, '../..'),
  path.resolve(__dirname, '../../..'),
];

const envFiles: string[] = [];
const explicitEnvFile = process.env.ENV_FILE?.trim();
if (explicitEnvFile) envFiles.push(path.resolve(process.cwd(), explicitEnvFile));

for (const dir of searchDirs) envFiles.push(path.join(dir, `.env.${nodeEnv}`));

// The generic .env is a development/test convenience. Production deployments
// should use .env.production or real environment variables so development
// defaults can never leak into a production process.
if (nodeEnv !== 'production') {
  for (const dir of searchDirs) envFiles.push(path.join(dir, '.env'));
}

for (const candidate of new Set(envFiles)) {
  dotenv.config({ path: candidate, override: false });
}

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
  });

const durationToSeconds = (value: string): number => {
  const match = /^(\d+)\s*(s|m|h|d)?$/i.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: ${value}`);
  const amount = Number(match[1]);
  const unit = (match[2] ?? 's').toLowerCase();
  const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return amount * (multipliers[unit] ?? 1);
};

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_NAME: z.string().default('CivicPulse'),
    API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
    WEB_ORIGIN: z.string().default('http://localhost:4200'),

    MONGODB_URI: z.string().optional(),
    USE_IN_MEMORY_DB: booleanish.default(false),
    REDIS_URL: z.string().optional(),
    SYNC_INDEXES: booleanish.default(true),

    JWT_ACCESS_SECRET: z.string().min(16).default('dev-only-access-secret-change-before-deploying'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    COOKIE_SECURE: booleanish.default(false),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    STORAGE_DRIVER: z.enum(['local', 's3', 'vercel-blob']).default('local'),
    BLOB_READ_WRITE_TOKEN: z.string().optional(),
    OBJECT_STORAGE_ENDPOINT: z.string().optional(),
    OBJECT_STORAGE_REGION: z.string().default('us-east-1'),
    OBJECT_STORAGE_BUCKET: z.string().default('civicpulse-local'),
    OBJECT_STORAGE_ACCESS_KEY: z.string().optional(),
    OBJECT_STORAGE_SECRET_KEY: z.string().optional(),
    OBJECT_STORAGE_FORCE_PATH_STYLE: booleanish.default(true),
    PUBLIC_MEDIA_BASE_URL: z.string().optional(),
    LOCAL_UPLOAD_DIR: z.string().default('var/uploads'),

    AI_ENABLED: booleanish.default(false),
    AI_SERVICE_URL: z.string().url().default('http://localhost:8000'),
    AI_SERVICE_TOKEN: z.string().optional(),

    MAP_STYLE_URL: z.string().optional(),
    GEOCODING_PROVIDER: z.string().optional(),
    GEOCODING_API_KEY: z.string().optional(),

    EMAIL_PROVIDER: z.enum(['console', 'disabled']).default('console'),
    EMAIL_FROM: z.string().default('CivicPulse <noreply@civicpulse.local>'),
    OTP_PROVIDER: z.enum(['disabled', 'console']).default('disabled'),

    DEFAULT_CITY_SLUG: z.string().default('vadodara'),
    DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
    DEMO_MODE: booleanish.default(true),
    SEED_DEMO_DATA: booleanish.default(true),
    SEED_FORCE: booleanish.default(false),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    TRUST_PROXY: booleanish.default(false),
    SOCKET_ENABLED: booleanish.default(true),
    START_SCHEDULER: booleanish.default(true),

    PUBLIC_LOCATION_PRECISION: z.coerce.number().int().min(2).max(5).default(3),
    PERSONAL_INFO_REDACTION: booleanish.default(true),
    PUBLIC_SUPPRESSION_THRESHOLD: z.coerce.number().int().min(1).max(100).default(5),
    VERIFICATION_WINDOW_DAYS: z.coerce.number().int().min(1).max(90).default(7),

    UPLOAD_MAX_IMAGE_MB: z.coerce.number().int().min(1).max(50).default(10),
    UPLOAD_MAX_VIDEO_MB: z.coerce.number().int().min(1).max(200).default(25),
    ALLOW_VIDEO_UPLOADS: booleanish.default(true),

    DEMO_ADMIN_PASSWORD: z.string().optional(),
    DEMO_USER_PASSWORD: z.string().optional(),

    SENTRY_DSN: z.string().optional(),
    RATE_LIMIT_DISABLED: booleanish.default(false),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production') {
      if (value.JWT_ACCESS_SECRET.includes('dev-only') || value.JWT_ACCESS_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'Production requires a unique JWT_ACCESS_SECRET of at least 32 characters.',
        });
      }
      if (!value.MONGODB_URI && !value.USE_IN_MEMORY_DB) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'MONGODB_URI is required in production.',
        });
      }
      if (value.USE_IN_MEMORY_DB) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['USE_IN_MEMORY_DB'],
          message: 'The in-memory database is not permitted in production.',
        });
      }
      if (!value.COOKIE_SECURE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE must be true in production.',
        });
      }
      if (value.STORAGE_DRIVER === 's3' && (!value.OBJECT_STORAGE_ACCESS_KEY || !value.OBJECT_STORAGE_SECRET_KEY)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['OBJECT_STORAGE_ACCESS_KEY'],
          message: 'S3 storage requires access key and secret key in production.',
        });
      }
      if (value.STORAGE_DRIVER === 'vercel-blob' && !value.BLOB_READ_WRITE_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['BLOB_READ_WRITE_TOKEN'],
          message: 'Vercel Blob storage requires BLOB_READ_WRITE_TOKEN in production.',
        });
      }
      if (value.SEED_DEMO_DATA) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SEED_DEMO_DATA'],
          message: 'Demo seeding must be explicitly disabled in production.',
        });
      }
      if (value.DEMO_MODE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DEMO_MODE'],
          message: 'DEMO_MODE must be false in production.',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

let parsed: Env;
try {
  parsed = envSchema.parse(process.env);
} catch (error) {
  if (error instanceof z.ZodError) {
    // eslint-disable-next-line no-console
    console.error('Invalid environment configuration:');
    for (const issue of error.issues) {
      // eslint-disable-next-line no-console
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
  }
  process.exit(1);
}

// In development, if no Mongo URI is supplied, transparently use an in-memory
// MongoDB so the app can run with a single command. This is never allowed in
// production by the schema above.
const useInMemoryDb = parsed.NODE_ENV !== 'production' && (parsed.USE_IN_MEMORY_DB || !parsed.MONGODB_URI);

export const env = {
  ...parsed,
  isProduction: parsed.NODE_ENV === 'production',
  isTest: parsed.NODE_ENV === 'test',
  isDevelopment: parsed.NODE_ENV === 'development',
  useInMemoryDb,
  accessTokenTtlSeconds: durationToSeconds(parsed.JWT_ACCESS_TTL),
  refreshTokenTtlMs: parsed.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  webOrigins: parsed.WEB_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  demoAdminPassword: parsed.DEMO_ADMIN_PASSWORD || 'Admin@12345',
  demoUserPassword: parsed.DEMO_USER_PASSWORD || 'CivicPulse@123',
};

export const isDemoPasswordConfigured = Boolean(parsed.DEMO_ADMIN_PASSWORD || parsed.DEMO_USER_PASSWORD);
