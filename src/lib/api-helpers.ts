import type { ZodType } from 'zod';
import { parseWithSchema, readJsonBody, type ApiRequestContext } from './http';
import type { ServiceActor } from './services/types';

export type RouteParams<T extends Record<string, string>> = { params: Promise<T> };

export function metaOf(ctx: ApiRequestContext): { ip: string; userAgent: string } {
  return { ip: ctx.ip, userAgent: ctx.userAgent };
}

export function actorOf(user: { id: string; email: string; name: string }): ServiceActor {
  return { id: user.id, email: user.email, name: user.name };
}

export async function readBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  return parseWithSchema(schema, await readJsonBody(req));
}

/** Only allows same-site relative redirect targets (prevents open redirects). */
export function safeNextPath(next: unknown, fallback = '/dashboard'): string {
  if (typeof next !== 'string') return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  return next;
}

export function searchParamsOf(req: Request): URLSearchParams {
  return new URL(req.url, 'http://localhost').searchParams;
}

/** 302 redirect that may also set cookies (login, OAuth, verification). */
export function redirectResponse(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 302, headers });
}

/** Appends cookies to an existing response (e.g. redirect produced by a helper). */
export function withCookies(response: Response, cookies: string[]): Response {
  for (const cookie of cookies) response.headers.append('set-cookie', cookie);
  return response;
}
