import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startEmbeddedPostgres, type EmbeddedPgHandle } from '../../scripts/lib/embedded-pg';
import {
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_NAME,
  E2E_ADMIN_PASSWORD,
  E2E_APP_URL,
  E2E_DATABASE_URL,
  E2E_PG_DATA_DIR,
  E2E_PG_PORT,
  E2E_STORAGE_DIR,
} from './env';

function runNode(scriptArgs: string[], env: NodeJS.ProcessEnv, label: string): void {
  const result = spawnSync(process.execPath, scriptArgs, {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) {
    throw new Error(
      `${label} failed (exit ${result.status ?? 'null'}).\n--- stdout ---\n${result.stdout ?? ''}\n--- stderr ---\n${result.stderr ?? ''}`,
    );
  }
}

/**
 * Playwright global setup: boots a fresh, dedicated PostgreSQL cluster for the
 * E2E run, applies every Prisma migration and seeds plans, template categories,
 * platform settings and the platform administrator. The returned function stops
 * PostgreSQL once the run finishes.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  fs.rmSync(path.resolve(process.cwd(), E2E_STORAGE_DIR), { recursive: true, force: true });

  let handle: EmbeddedPgHandle;
  try {
    handle = await startEmbeddedPostgres({
      port: E2E_PG_PORT,
      dataDir: E2E_PG_DATA_DIR,
      databases: ['weblance_e2e'],
      fresh: true,
      quiet: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Unable to start the E2E PostgreSQL server on port ${E2E_PG_PORT}. Make sure no other test run is using that port.\n${message}`,
    );
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_URL: E2E_DATABASE_URL,
    APP_URL: E2E_APP_URL,
    MAIL_TRANSPORT: 'local',
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_DIR: E2E_STORAGE_DIR,
    SEED_ADMIN_EMAIL: E2E_ADMIN_EMAIL,
    SEED_ADMIN_NAME: E2E_ADMIN_NAME,
    SEED_ADMIN_PASSWORD: E2E_ADMIN_PASSWORD,
  };

  try {
    runNode(['node_modules/prisma/build/index.js', 'migrate', 'deploy'], env, 'prisma migrate deploy');
    runNode(['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts'], env, 'prisma seed');
  } catch (error) {
    await handle.stop().catch(() => undefined);
    throw error;
  }

  return async () => {
    await handle.stop().catch(() => undefined);
  };
}
