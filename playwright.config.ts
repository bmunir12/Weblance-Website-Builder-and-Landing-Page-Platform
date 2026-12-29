import { defineConfig, devices } from '@playwright/test';
import {
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_NAME,
  E2E_ADMIN_PASSWORD,
  E2E_APP_URL,
  E2E_DATABASE_URL,
  E2E_PORT,
  E2E_STORAGE_DIR,
} from './tests/e2e/env';

/**
 * Playwright configuration for Weblance E2E tests.
 *
 * The suite runs against a production build (`next start`) on port 3100 with a
 * dedicated, freshly migrated + seeded PostgreSQL cluster on port 55434
 * (booted by tests/e2e/global-setup.ts). Run `npm run build` before
 * `npm run test:e2e`.
 */
export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  outputDir: 'test-results/artifacts',
  use: {
    baseURL: E2E_APP_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${E2E_PORT}`,
    url: `${E2E_APP_URL}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      NODE_ENV: 'production',
      APP_URL: E2E_APP_URL,
      DATABASE_URL: E2E_DATABASE_URL,
      AUTH_SECRET: process.env.AUTH_SECRET ?? '',
      APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY ?? '',
      MAIL_TRANSPORT: 'local',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: E2E_STORAGE_DIR,
      JOB_QUEUE_DRIVER: 'database',
      OAUTH_ALLOW_MOCK: 'true',
      OAUTH_GOOGLE_CLIENT_ID: '',
      OAUTH_GOOGLE_CLIENT_SECRET: '',
      OAUTH_MICROSOFT_CLIENT_ID: '',
      OAUTH_MICROSOFT_CLIENT_SECRET: '',
      OAUTH_MICROSOFT_TENANT: 'common',
      SEED_ADMIN_EMAIL: E2E_ADMIN_EMAIL,
      SEED_ADMIN_PASSWORD: E2E_ADMIN_PASSWORD,
      SEED_ADMIN_NAME: E2E_ADMIN_NAME,
      PLATFORM_DOMAIN: process.env.PLATFORM_DOMAIN || 'weblance.app',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
});
