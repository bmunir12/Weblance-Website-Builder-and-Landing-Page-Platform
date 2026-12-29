import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { stopEmbeddedPostgres } from './lib/embedded-pg';

/**
 * Stops a cluster previously started with `npm run db:start`.
 * The primary way to stop it is Ctrl+C in the db:start terminal; this helper is
 * for the case where that process is gone but the postgres child is still alive.
 */
async function main(): Promise<void> {
  const dataDir = path.resolve(process.cwd(), '.data/pg-dev');
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
    console.log('No local database cluster found at .data/pg-dev');
    return;
  }
  try {
    await stopEmbeddedPostgres('.data/pg-dev');
    console.log('Embedded PostgreSQL stopped.');
  } catch (error) {
    console.log('PostgreSQL was not running (or could not be stopped):', error instanceof Error ? error.message : error);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
