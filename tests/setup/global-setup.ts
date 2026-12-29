import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { startEmbeddedPostgres } from '../../scripts/lib/embedded-pg';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55433/weblance_test?schema=public';

const PG_PORT = 55433;
const PG_DATA_DIR = '.data/pg-test';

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
 * Vitest global setup: boots a dedicated PostgreSQL cluster for the test run
 * (fresh data directory), applies every Prisma migration and runs the seed.
 * The teardown function stops PostgreSQL when the run finishes.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const handle = await startEmbeddedPostgres({
    port: PG_PORT,
    dataDir: PG_DATA_DIR,
    databases: ['weblance_test'],
    fresh: true,
    quiet: true,
  });

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB_URL,
    APP_URL: 'http://localhost:3000',
    MAIL_TRANSPORT: 'local',
    SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD || 'Weblance#Admin2026',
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
