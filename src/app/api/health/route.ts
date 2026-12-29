import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Liveness/readiness probe for container orchestrators and load balancers.
 * Verifies the process can serve traffic and reach PostgreSQL. It never
 * exposes configuration values, credentials or tenant data.
 */
export async function GET(): Promise<Response> {
  const startedAt = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json(
      {
        status: 'ok',
        service: 'weblance',
        checks: { database: 'ok' },
        latencyMs: Date.now() - startedAt,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return Response.json(
      {
        status: 'error',
        service: 'weblance',
        checks: { database: 'unreachable' },
        latencyMs: Date.now() - startedAt,
      },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
