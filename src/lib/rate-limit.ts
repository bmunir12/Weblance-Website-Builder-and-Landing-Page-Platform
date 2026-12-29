import { db } from './db';
import { Errors } from './errors';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Fixed-window rate limiter persisted in PostgreSQL so that limits are shared
 * across all application instances. Suitable for authentication and public
 * endpoints until a Redis-backed adapter is configured.
 */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);

  const existing = await db.rateLimitBucket.findUnique({ where: { key } });

  if (!existing || existing.resetAt.getTime() <= now.getTime()) {
    await db.rateLimitBucket.upsert({
      where: { key },
      create: { key, count: 1, resetAt },
      update: { count: 1, resetAt },
    });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt.getTime() - now.getTime()) / 1000)),
    };
  }

  const updated = await db.rateLimitBucket.update({
    where: { key },
    data: { count: { increment: 1 } },
  });

  return {
    allowed: updated.count <= limit,
    remaining: Math.max(0, limit - updated.count),
    retryAfterSeconds: updated.count > limit ? Math.max(1, Math.ceil((updated.resetAt.getTime() - now.getTime()) / 1000)) : 0,
  };
}

/** consumeRateLimit + throw a 429 AppError when the limit is exceeded. */
export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  message = 'Too many requests. Please wait a moment and try again.',
): Promise<void> {
  const result = await consumeRateLimit(key, limit, windowSeconds);
  if (!result.allowed) {
    throw Errors.tooManyRequests(message, result.retryAfterSeconds);
  }
}

/** Clears buckets whose window has passed. Called by the background worker. */
export async function purgeExpiredRateLimitBuckets(): Promise<number> {
  const result = await db.rateLimitBucket.deleteMany({ where: { resetAt: { lte: new Date() } } });
  return result.count;
}
