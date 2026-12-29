import 'dotenv/config';
import { registerMailerJobHandlers } from '../src/lib/mailer';
import { processJobsOnce, recoverStalledJobs } from '../src/lib/jobs';
import { db } from '../src/lib/db';
import { purgeExpiredRateLimitBuckets } from '../src/lib/rate-limit';

/**
 * Background worker for the database-backed job queue.
 *
 * In local development the mailer delivers inline, so the worker is optional.
 * Run it with `npm run worker` when experimenting with queued jobs; in
 * production it runs as a separate container/process (see docker-compose.yml).
 */
const POLL_INTERVAL_MS = 2_000;
const RECOVERY_INTERVAL_MS = 60_000;
const CLEANUP_INTERVAL_MS = 10 * 60_000;

let stopping = false;
const workerId = `worker-${process.pid}`;

async function loop(): Promise<void> {
  registerMailerJobHandlers();
  let lastRecovery = 0;
  let lastCleanup = 0;
  console.log(`[worker] ${workerId} started`);

  while (!stopping) {
    try {
      const now = Date.now();
      if (now - lastRecovery > RECOVERY_INTERVAL_MS) {
        lastRecovery = now;
        const recovered = await recoverStalledJobs();
        if (recovered > 0) console.warn(`[worker] recovered ${recovered} stalled job(s)`);
      }
      if (now - lastCleanup > CLEANUP_INTERVAL_MS) {
        lastCleanup = now;
        const cleaned = await purgeExpiredRateLimitBuckets();
        if (cleaned > 0) console.log(`[worker] cleaned ${cleaned} expired rate-limit bucket(s)`);
      }
      const result = await processJobsOnce(workerId, 20);
      if (result.processed === 0) await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    } catch (error) {
      console.error('[worker] loop error', error);
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopping = true;
    void db.$disconnect().finally(() => process.exit(0));
  });
}

void loop();
