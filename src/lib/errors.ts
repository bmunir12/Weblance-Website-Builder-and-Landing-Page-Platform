export interface FieldIssue {
  path: string;
  message: string;
}

/** Domain error with a stable machine-readable code and HTTP status. */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: FieldIssue[];
  retryAfterSeconds?: number;

  constructor(code: string, message: string, status: number, details?: FieldIssue[]) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  withRetryAfter(seconds: number): this {
    this.retryAfterSeconds = seconds;
    return this;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Central factory so status codes and codes stay consistent across modules. */
export const Errors = {
  badRequest: (message = 'The request could not be processed.', code = 'BAD_REQUEST') =>
    new AppError(code, message, 400),
  unauthorized: (message = 'You need to sign in to continue.') => new AppError('UNAUTHORIZED', message, 401),
  forbidden: (message = 'You do not have permission to perform this action.') =>
    new AppError('FORBIDDEN', message, 403),
  notFound: (resource = 'Resource') => new AppError('NOT_FOUND', `${resource} not found.`, 404),
  conflict: (message: string, code = 'CONFLICT') => new AppError(code, message, 409),
  validation: (details: FieldIssue[], message = 'Please check the highlighted fields.') =>
    new AppError('VALIDATION_ERROR', message, 422, details),
  tooManyRequests: (message: string, retryAfterSeconds: number) =>
    new AppError('TOO_MANY_REQUESTS', message, 429).withRetryAfter(retryAfterSeconds),
  invalidCredentials: () => new AppError('INVALID_CREDENTIALS', 'Incorrect email or password.', 401),
  emailNotVerified: () =>
    new AppError('EMAIL_NOT_VERIFIED', 'Please verify your email address before signing in.', 403),
  accountSuspended: () =>
    new AppError('ACCOUNT_SUSPENDED', 'This account has been suspended. Please contact support.', 403),
  invalidToken: (message = 'This link is invalid or has expired.') => new AppError('INVALID_TOKEN', message, 400),
  planLimit: (message: string) => new AppError('PLAN_LIMIT_REACHED', message, 403),
  upgradeRequired: (message: string) => new AppError('UPGRADE_REQUIRED', message, 403),
  ownershipRequired: (message: string) => new AppError('OWNERSHIP_REQUIRED', message, 409),
  internal: () => new AppError('INTERNAL_ERROR', 'Something went wrong on our side. Please try again.', 500),
} as const;

export function errorPayload(error: AppError) {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
      ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
    },
  };
}
