export interface ApiErrorDetail {
  path: string;
  message: string;
}

/** Error thrown by `apiFetch` for any non-2xx response. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[];
  readonly retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, details?: ApiErrorDetail[], retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }

  /** Field errors keyed by dotted path (for react-hook-form setError). */
  fieldErrors(): Record<string, string> {
    const map: Record<string, string> = {};
    for (const detail of this.details ?? []) {
      if (!map[detail.path]) map[detail.path] = detail.message;
    }
    return map;
  }
}

type FetchOptions = Omit<RequestInit, 'body'> & { body?: unknown };

/**
 * JSON fetch wrapper for the browser. Cookies are sent same-origin by default.
 * Throws ApiClientError with the server's error code/message for non-2xx responses.
 */
export async function apiFetch<T = unknown>(path: string, options: FetchOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      ...rest,
      headers: {
        accept: 'application/json',
        ...(body !== undefined && !isFormData ? { 'content-type': 'application/json' } : {}),
        ...(headers ?? {}),
      },
      ...(body !== undefined && !isFormData ? { body: JSON.stringify(body) } : isFormData ? { body: body as FormData } : {}),
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'We could not reach the server. Check your connection and try again.');
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errorBody = (payload as { error?: { code?: string; message?: string; details?: ApiErrorDetail[]; retryAfterSeconds?: number } } | null)?.error;
    throw new ApiClientError(
      response.status,
      errorBody?.code ?? 'REQUEST_FAILED',
      errorBody?.message ?? `Request failed (${response.status}).`,
      errorBody?.details,
      errorBody?.retryAfterSeconds,
    );
  }

  return payload as T;
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
