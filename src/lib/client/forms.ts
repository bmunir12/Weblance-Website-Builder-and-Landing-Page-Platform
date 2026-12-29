import { zodResolver } from '@hookform/resolvers/zod';
import type { FieldValues, Path, Resolver, UseFormSetError } from 'react-hook-form';
import type { ZodType } from 'zod';
import { ApiClientError } from './api';

/** Typed bridge between Zod schemas and react-hook-form (input/output defaults included). */
export function resolverFor<T extends FieldValues>(schema: ZodType): Resolver<T> {
  return zodResolver(schema as never) as unknown as Resolver<T>;
}

/**
 * Applies server-side field errors (422 VALIDATION_ERROR) to the form and
 * returns true when at least one error was mapped to a field.
 */
export function applyFieldErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>): boolean {
  if (!(error instanceof ApiClientError) || !error.details?.length) return false;
  let applied = false;
  for (const detail of error.details) {
    setError(detail.path as Path<T>, { type: 'server', message: detail.message });
    applied = true;
  }
  return applied;
}
