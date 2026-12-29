import { z } from 'zod';

/**
 * Server-side environment configuration.
 * Validated lazily (on first use) so that `next build` and unit tests that do
 * not touch the environment never fail because of unrelated missing values.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  PLATFORM_DOMAIN: z.string().min(3).default('weblance.app'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  APP_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'APP_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)'),

  MAIL_TRANSPORT: z.enum(['local', 'smtp']).default('local'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('storage'),
  JOB_QUEUE_DRIVER: z.enum(['database', 'redis']).default('database'),

  OAUTH_GOOGLE_CLIENT_ID: z.string().default(''),
  OAUTH_GOOGLE_CLIENT_SECRET: z.string().default(''),
  OAUTH_MICROSOFT_CLIENT_ID: z.string().default(''),
  OAUTH_MICROSOFT_CLIENT_SECRET: z.string().default(''),
  OAUTH_MICROSOFT_TENANT: z.string().default('common'),
  OAUTH_ALLOW_MOCK: z
    .string()
    .default('false')
    .transform((value) => value === 'true'),

  SEED_ADMIN_EMAIL: z.string().default('admin@weblance.io'),
  SEED_ADMIN_PASSWORD: z.string().default(''),
  SEED_ADMIN_NAME: z.string().default('Weblance Admin'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid environment configuration - ${details}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test helper: clears the cached environment so the next getEnv() re-reads process.env. */
export function resetEnvCache(): void {
  cached = null;
}

export function isProduction(): boolean {
  return getEnv().NODE_ENV === 'production';
}

export function isTest(): boolean {
  return getEnv().NODE_ENV === 'test';
}
