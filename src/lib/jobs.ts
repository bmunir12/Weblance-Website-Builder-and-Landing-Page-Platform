import { Prisma, type Job } from '@prisma/client';
import { db } from './db';

export type JobPayload = Record<string, unknown>;
export type JobHandler = (payload: JobPayload) => Promise<void>;

const handlers = new Map<string, JobHandler>();

/** Registers the processor for a job type. Workers import the handlers module. */
export function registerJobHandler(type: string, handler: JobHandler): void {
  handlers.set(type, handler);
}

export function getRegisteredJobTypes(): string[] {
  return [...handlers.keys()];
}

export function clearJobHandlers(): void {
  handlers.clear();
}

export interface EnqueueJobInput {
  type: string;
  payload?: JobPayload;
  runAt?: Date;
  maxAttempts?: number;
  queue?: string;
  dedupeKey?: string;
}

/**
 * Durable, database-backed job queue. Enqueue is idempotent when `dedupeKey`
 * is provided, which lets callers safely retry without duplicating work.
 */
export async function enqueueJob(input: EnqueueJobInput): Promise<{ id: string }> {
  if (input.dedupeKey) {
    const existing = await db.job.findUnique({ where: { dedupeKey: input.dedupeKey }, select: { id: true } });
    if (existing) return existing;
  }
  const job = await db.job.create({
    data: {
      type: input.type,
      payload: (input.payload ?? {}) as Prisma.InputJsonValue,
      runAt: input.runAt ?? new Date(),
      maxAttempts: input.maxAttempts ?? 3,
      queue: input.queue ?? 'default',
      dedupeKey: input.dedupeKey ?? null,
    },
    select: { id: true },
  });
  return job;
}

/** Atomically claims the next due job for a worker. Returns null when idle. */
export async function claimNextJob(workerId: string, queue = 'default'): Promise<Job | null> {
  const now = new Date();
  const candidates = await db.job.findMany({
    where: { queue, status: 'PENDING', runAt: { lte: now } },
    orderBy: { runAt: 'asc' },
    take: 5,
    select: { id: true },
  });
  for (const candidate of candidates) {
    const claimed = await db.job.updateMany({
      where: { id: candidate.id, status: 'PENDING' },
      data: { status: 'PROCESSING', lockedAt: now, lockedBy: workerId, attempts: { increment: 1 } },
    });
    if (claimed.count === 1) {
      return db.job.findUnique({ where: { id: candidate.id } });
    }
  }
  return null;
}

/**
 * Executes a claimed job. Failed jobs are retried with exponential backoff and
 * move to DEAD once maxAttempts is reached so failures stay observable.
 */
export async function runJob(job: Job): Promise<boolean> {
  const handler = handlers.get(job.type);
  try {
    if (!handler) {
      throw new Error(`No handler registered for job type "${job.type}".`);
    }
    await handler(job.payload as JobPayload);
    await db.job.update({
      where: { id: job.id },
      data: { status: 'COMPLETED', completedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null },
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const exhausted = job.attempts >= job.maxAttempts;
    const backoffMs = Math.min(60 * 60 * 1000, 5_000 * 2 ** Math.max(0, job.attempts - 1));
    await db.job.update({
      where: { id: job.id },
      data: exhausted
        ? { status: 'DEAD', lastError: message, lockedAt: null, lockedBy: null }
        : {
            status: 'PENDING',
            lastError: message,
            runAt: new Date(Date.now() + backoffMs),
            lockedAt: null,
            lockedBy: null,
          },
    });
    return false;
  }
}

export interface ProcessResult {
  processed: number;
  succeeded: number;
  failed: number;
}

/** Claims and runs due jobs once (used by the worker loop and inline dev delivery). */
export async function processJobsOnce(workerId = 'worker', limit = 25, queue = 'default'): Promise<ProcessResult> {
  const result: ProcessResult = { processed: 0, succeeded: 0, failed: 0 };
  for (let i = 0; i < limit; i += 1) {
    const job = await claimNextJob(workerId, queue);
    if (!job) break;
    result.processed += 1;
    const ok = await runJob(job);
    if (ok) result.succeeded += 1;
    else result.failed += 1;
  }
  return result;
}

/** Re-queues jobs stuck in PROCESSING after a worker crash. */
export async function recoverStalledJobs(staleAfterMs = 5 * 60 * 1000): Promise<number> {
  const cutoff = new Date(Date.now() - staleAfterMs);
  const stalled = await db.job.findMany({
    where: { status: 'PROCESSING', lockedAt: { lt: cutoff } },
    select: { id: true, attempts: true, maxAttempts: true },
  });
  for (const job of stalled) {
    await db.job.update({
      where: { id: job.id },
      data:
        job.attempts >= job.maxAttempts
          ? { status: 'DEAD', lastError: 'Worker stopped responding.', lockedAt: null, lockedBy: null }
          : { status: 'PENDING', runAt: new Date(), lockedAt: null, lockedBy: null, lastError: 'Worker stopped responding.' },
    });
  }
  return stalled.length;
}
