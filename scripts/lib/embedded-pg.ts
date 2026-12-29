import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export interface EmbeddedPgOptions {
  /** TCP port the cluster listens on (127.0.0.1 only). */
  port: number;
  /** Directory used for the PostgreSQL data directory. */
  dataDir: string;
  /** Databases that must exist once the cluster is running. */
  databases: string[];
  /** When true the data directory is wiped before initialisation (used by tests). */
  fresh?: boolean;
  /** Suppress PostgreSQL log output. */
  quiet?: boolean;
}

export interface EmbeddedPgHandle {
  pg: EmbeddedPostgres;
  stop: () => Promise<void>;
}

/** Maps the running platform to the matching PostgreSQL binary package used by embedded-postgres. */
function nativePackageName(): string | null {
  const packages: Record<string, Record<string, string>> = {
    win32: { x64: '@embedded-postgres/windows-x64' },
    darwin: { arm64: '@embedded-postgres/darwin-arm64', x64: '@embedded-postgres/darwin-x64' },
    linux: {
      arm64: '@embedded-postgres/linux-arm64',
      arm: '@embedded-postgres/linux-arm',
      ia32: '@embedded-postgres/linux-ia32',
      ppc64: '@embedded-postgres/linux-ppc64',
      x64: '@embedded-postgres/linux-x64',
    },
  };
  return packages[process.platform]?.[process.arch] ?? null;
}

/** Resolves `pg_ctl` shipped next to the embedded `postgres` binary, or null when unavailable. */
function resolvePgCtl(): string | null {
  const pkg = nativePackageName();
  if (!pkg) return null;
  try {
    // Resolve from the project root rather than `import.meta.url`: Playwright transpiles its global
    // setup to CommonJS, where `import.meta` is unavailable.
    const requireFromProject = createRequire(path.join(process.cwd(), 'package.json'));
    const entry = requireFromProject.resolve(pkg);
    const bin = path.resolve(
      path.dirname(entry),
      '..',
      'native',
      'bin',
      process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl',
    );
    return fs.existsSync(bin) ? bin : null;
  } catch {
    return null;
  }
}

/**
 * Graceful `pg_ctl stop -m fast` against a data directory.
 * Returns true when the cluster was shut down cleanly, or when no cluster is running.
 *
 * Why not `EmbeddedPostgres.stop()` directly: on Windows the library force-kills only the
 * postmaster process tree (`taskkill /f /t`), which can leave orphaned `postgres` child
 * processes behind. Those orphans keep the port and the shared memory segment alive, so the
 * next `initdb` fails with "pre-existing shared memory block is still in use". A graceful
 * shutdown lets the postmaster stop and reap every child itself.
 */
function stopWithPgCtl(dataDir: string): boolean {
  const pidFile = path.join(dataDir, 'postmaster.pid');
  if (!fs.existsSync(pidFile)) return true;
  const pgCtl = resolvePgCtl();
  if (!pgCtl) return false;
  const result = spawnSync(pgCtl, ['-D', dataDir, 'stop', '-m', 'fast', '-w', '-t', '30'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return result.status === 0;
}

/** Stops a cluster started with `startEmbeddedPostgres` (used by `npm run db:stop`). */
export async function stopEmbeddedPostgres(dataDirInput: string): Promise<void> {
  stopWithPgCtl(path.resolve(process.cwd(), dataDirInput));
}

/**
 * Starts a real PostgreSQL server from the embedded-postgres distribution.
 * Used for local development (npm run db:start) and by the automated test suites
 * so that no Docker or system PostgreSQL installation is required.
 */
export async function startEmbeddedPostgres(options: EmbeddedPgOptions): Promise<EmbeddedPgHandle> {
  const dataDir = path.resolve(process.cwd(), options.dataDir);

  if (options.fresh && fs.existsSync(dataDir)) {
    // If an interrupted earlier run left its cluster behind, shut it down cleanly before wiping the
    // data directory; otherwise its orphaned processes would keep the port and shared memory busy.
    stopWithPgCtl(dataDir);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  fs.mkdirSync(dataDir, { recursive: true });

  const alreadyInitialised = fs.existsSync(path.join(dataDir, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    port: options.port,
    user: 'postgres',
    password: 'postgres',
    persistent: true,
    authMethod: 'password',
    onLog: options.quiet ? () => {} : (message: string) => {
      const line = String(message).trim();
      if (line) console.log(`[postgres] ${line}`);
    },
    onError: options.quiet ? () => {} : (error: unknown) => console.error('[postgres:error]', error),
  });

  if (!alreadyInitialised) {
    await pg.initialise();
  }

  await pg.start();

  for (const database of options.databases) {
    try {
      await pg.createDatabase(database);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // 42P04 = duplicate_database
      if (!message.includes('already exists') && !message.includes('42P04')) {
        throw error;
      }
    }
  }

  return {
    pg,
    stop: async () => {
      if (stopWithPgCtl(dataDir)) return;
      // Fall back to the library's forced kill when graceful shutdown is unavailable, but never let
      // teardown hang if the process has already exited (its `exit` event would never fire again).
      await Promise.race([
        pg.stop().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
      ]);
    },
  };
}
