import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'vitest/config';

// Load local secrets/defaults (AUTH_SECRET, APP_ENCRYPTION_KEY...) before the
// configuration is evaluated. Tests override the database + storage targets.
loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55433/weblance_test?schema=public';

const sharedEnv: Record<string, string> = {
  NODE_ENV: 'test',
  APP_URL: 'http://localhost:3000',
  DATABASE_URL: TEST_DATABASE_URL,
  MAIL_TRANSPORT: 'local',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: '.data/test-storage',
  JOB_QUEUE_DRIVER: 'database',
  OAUTH_ALLOW_MOCK: 'true',
  SEED_ADMIN_EMAIL: 'admin@weblance.io',
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD || 'Weblance#Admin2026',
  SEED_ADMIN_NAME: 'Weblance Admin',
};

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
      '@tests': path.resolve(process.cwd(), 'tests'),
    },
  },
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    globalSetup: ['tests/setup/global-setup.ts'],
    setupFiles: ['tests/setup/setup.ts'],
    env: sharedEnv,
    // Integration tests share one PostgreSQL database and truncate between
    // tests, so files must run sequentially.
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 30_000,
    hookTimeout: 60_000,
    restoreMocks: true,
    reporters: ['default'],
  },
});
