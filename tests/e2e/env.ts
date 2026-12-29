import path from 'node:path';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

/** Shared constants for the Playwright config, global setup and E2E specs. */
export const E2E_PORT = 3100;
export const E2E_APP_URL = `http://localhost:${E2E_PORT}`;
export const E2E_PG_PORT = 55434;
export const E2E_PG_DATA_DIR = '.data/pg-e2e';
export const E2E_STORAGE_DIR = '.data/e2e-storage';
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55434/weblance_e2e?schema=public';
export const E2E_ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@weblance.io';
export const E2E_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Weblance#Admin2026';
export const E2E_ADMIN_NAME = process.env.SEED_ADMIN_NAME || 'Weblance Admin';
