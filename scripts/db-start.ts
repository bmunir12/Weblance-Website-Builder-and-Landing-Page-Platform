import 'dotenv/config';
import { startEmbeddedPostgres } from './lib/embedded-pg';

const PORT = 55432;
const DATA_DIR = '.data/pg-dev';

async function main() {
  console.log('Starting local PostgreSQL (embedded-postgres)...');
  const handle = await startEmbeddedPostgres({
    port: PORT,
    dataDir: DATA_DIR,
    databases: ['weblance_dev'],
    quiet: true,
  });

  console.log('');
  console.log('  PostgreSQL is ready');
  console.log(`  Host:     127.0.0.1:${PORT}`);
  console.log('  Database: weblance_dev');
  console.log('  User:     postgres / postgres');
  console.log('');
  console.log('  Keep this process running while developing. Press Ctrl+C to stop.');

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    console.log('\nStopping PostgreSQL...');
    await handle.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Keep the process (and therefore the postgres child process) alive.
  await new Promise<void>(() => {});
}

main().catch((error) => {
  console.error('Failed to start embedded PostgreSQL:', error);
  process.exit(1);
});
