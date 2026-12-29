import { describe, expect, it } from 'vitest';
import { GET } from '@/app/api/health/route';

describe('health endpoint', () => {
  it('reports ok with a reachable database and never caches the response', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = (await response.json()) as {
      status: string;
      service: string;
      checks: { database: string };
      latencyMs: number;
    };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('weblance');
    expect(body.checks).toEqual({ database: 'ok' });
    expect(typeof body.latencyMs).toBe('number');
    expect(Object.keys(body).sort()).toEqual(['checks', 'latencyMs', 'service', 'status']);
  });
});
