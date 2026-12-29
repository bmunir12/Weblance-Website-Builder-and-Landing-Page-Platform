import { parse as parseCookieHeader, serialize as serializeCookieHeader } from 'cookie';
import type { ZodType } from 'zod';
import { isProduction } from './env';
import { AppError, Errors, errorPayload, isAppError } from './errors';

export interface ApiRequestContext {
  req: Request;
  ip: string;
  userAgent: string;
  cookies: Record<string, string | undefined>;
}

export interface ResponseOptions {
  status?: number;
  cookies?: string[];
  headers?: Record<string, string>;
}

export function jsonResponse(data: unknown, options: ResponseOptions = {}): Response {
  const headers = new Headers(options.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  for (const cookie of options.cookies ?? []) {
    headers.append('set-cookie', cookie);
  }
  return new Response(JSON.stringify(data), { status: options.status ?? 200, headers });
}

export function emptyResponse(status = 204, cookies: string[] = []): Response {
  const headers = new Headers();
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status, headers });
}

export function getCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get('cookie');
  if (!header) return undefined;
  return parseCookieHeader(header)[name];
}

export interface CookieOptions {
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'lax' | 'strict' | 'none';
  path?: string;
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  return serializeCookieHeader(name, value, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction() || process.env.APP_URL?.startsWith('https://') === true,
    ...options,
  });
}

export function clearCookie(name: string): string {
  return serializeCookie(name, '', { maxAge: 0, expires: new Date(0) });
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

export function getUserAgent(req: Request): string {
  return (req.headers.get('user-agent') ?? 'unknown').slice(0, 500);
}

export function buildRequestContext(req: Request): ApiRequestContext {
  const header = req.headers.get('cookie');
  return {
    req,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    cookies: header ? parseCookieHeader(header) : {},
  };
}

export async function readJsonBody(req: Request): Promise<unknown> {
  try {
    const text = await req.text();
    if (!text) return {};
    return JSON.parse(text) as unknown;
  } catch {
    throw Errors.badRequest('Request body must be valid JSON.', 'INVALID_JSON');
  }
}

/** Validates unknown input with Zod and converts failures into a 422 AppError. */
export function parseWithSchema<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw Errors.validation(
      result.error.issues.map((issue) => ({
        path: issue.path.join('.') || '_root',
        message: issue.message,
      })),
    );
  }
  return result.data;
}

/**
 * Wraps a REST route handler:
 *  - blocks cross-origin state-changing requests (defence in depth alongside SameSite cookies)
 *  - converts AppError and unexpected failures into a consistent JSON error shape
 */
export async function api(req: Request, fn: (ctx: ApiRequestContext) => Promise<Response>): Promise<Response> {
  try {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.get('origin');
      const allowedOrigin = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;
      if (origin && origin !== allowedOrigin) {
        return jsonResponse(errorPayload(Errors.forbidden('Cross-origin request blocked.')), { status: 403 });
      }
    }
    return await fn(buildRequestContext(req));
  } catch (error) {
    if (isAppError(error)) {
      const headers: Record<string, string> = {};
      if (error.retryAfterSeconds) headers['retry-after'] = String(error.retryAfterSeconds);
      return jsonResponse(errorPayload(error), { status: error.status, headers });
    }
    console.error('[api] Unhandled error', error);
    const internal = Errors.internal();
    return jsonResponse(errorPayload(internal), { status: internal.status });
  }
}

/** Narrow unknown errors to AppError for callers that need custom handling. */
export function rethrowAsAppError(error: unknown): never {
  if (isAppError(error)) throw error;
  if (error instanceof Error) throw error;
  throw new AppError('UNKNOWN', 'Unexpected error', 500);
}
