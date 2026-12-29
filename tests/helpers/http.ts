import { SESSION_COOKIE } from '@/lib/constants';

export type RouteHandler = (req: Request, ctx: any) => Promise<Response> | Response;

export interface CallOptions {
  method?: string;
  /** JSON body (serialized automatically). */
  body?: unknown;
  /** Multipart form body (takes precedence over `body`). */
  form?: FormData;
  /** Raw request body (e.g. malformed JSON tests). */
  rawBody?: string;
  /** Cookie header value, e.g. "weblance_session=...". */
  cookie?: string;
  headers?: Record<string, string>;
  /** Dynamic route params, e.g. { id: 'abc' }. */
  params?: Record<string, string | string[]>;
}

export interface ApiResult<T = any> {
  status: number;
  body: T;
  text: string;
  headers: Headers;
  setCookies: string[];
}

export const TEST_ORIGIN = 'http://localhost:3000';

/** Invokes a Next.js App Router handler directly against a real Request. */
export async function call<T = any>(handler: RouteHandler, path: string, options: CallOptions = {}): Promise<ApiResult<T>> {
  const headers = new Headers(options.headers);
  if (options.cookie) headers.set('cookie', options.cookie);

  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form;
  } else if (options.rawBody !== undefined) {
    headers.set('content-type', 'application/json');
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }

  const method = options.method ?? 'GET';
  const req = new Request(`${TEST_ORIGIN}${path}`, { method, headers, body });
  const response = await handler(req, options.params ? { params: Promise.resolve(options.params) } : undefined);
  const text = await response.text();
  let parsed: unknown = text;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  } else {
    parsed = null;
  }

  return {
    status: response.status,
    body: parsed as T,
    text,
    headers: response.headers,
    setCookies: typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [],
  };
}

/**
 * Derives Next.js dynamic route params from a concrete request path for the
 * Phase 1 API surface, so tests can call handlers with the same URL they would
 * use over HTTP without repeating `params` by hand.
 */
function deriveRouteParams(path: string): Record<string, string | string[]> | undefined {
  const segments = path.split('?')[0]!.split('/').filter(Boolean);
  if (segments[0] === 'api') segments.shift();
  const [head, a, b, c] = segments;
  if (head === 'organizations' && a) {
    if (b === 'members' && c) return { id: a, memberId: c };
    if (b === 'invitations' && c) return { id: a, invitationId: c };
    return { id: a };
  }
  if (head === 'workspaces' && a) {
    if (b === 'members' && c) return { id: a, memberId: c };
    return { id: a };
  }
  if (head === 'invitations' && a) return { token: a };
  if (head === 'users' && a === 'me' && b === 'sessions' && c) return { id: c };
  if (head === 'media' && a) return { key: segments.slice(1) };
  if (head === 'admin' && a === 'users' && b && (c === 'suspend' || c === 'activate')) return { id: b };
  if (head === 'auth' && a === 'oauth' && b) return { provider: b };
  if (head === 'notifications' && a) return { id: a };
  return undefined;
}

/** Like `call`, but fills dynamic route params from the URL path automatically. */
export async function callRoute<T = any>(handler: RouteHandler, path: string, options: CallOptions = {}): Promise<ApiResult<T>> {
  return call<T>(handler, path, { ...options, params: options.params ?? deriveRouteParams(path) });
}

/** Extracts `name=value` from a response's Set-Cookie headers ('' when cleared/absent). */
export function cookieValue(result: ApiResult, name: string = SESSION_COOKIE): string | null {
  const header = result.setCookies.find((cookie) => cookie.startsWith(`${name}=`));
  if (!header) return null;
  const first = header.split(';')[0] ?? '';
  const value = first.slice(name.length + 1);
  return value || '';
}

/** Builds the Cookie header for a session cookie value. */
export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

/** Reads a Set-Cookie header attribute (for asserting HttpOnly / SameSite / Max-Age). */
export function cookieHeaderFor(result: ApiResult, name: string = SESSION_COOKIE): string | undefined {
  return result.setCookies.find((cookie) => cookie.startsWith(`${name}=`));
}

/** Standard JSON request headers for the API's same-origin check. */
export const SAME_ORIGIN: Record<string, string> = { origin: TEST_ORIGIN };
