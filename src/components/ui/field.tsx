import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string | null;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
  /** Optional element rendered on the right of the label row (e.g. "Forgot password?"). */
  labelAction?: ReactNode;
}

/** Wrapper tags must never receive control props (that would duplicate the control's `id`). */
const WRAPPER_TAGS = new Set(['div', 'span', 'p', 'section', 'fieldset']);

/**
 * Accessible form field wrapper: renders the label and wires `id`,
 * `aria-invalid` and `aria-describedby` onto the child control. The child must
 * be a control that forwards props to a real form element (Input, Textarea,
 * Select, PasswordInput). Layout wrappers are rendered untouched, so the inner
 * control is responsible for its own id/aria wiring.
 */
export function Field({ label, htmlFor, error, hint, required, className, children, labelAction }: FieldProps) {
  const describedBy = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;
  const isWrapper = isValidElement(children) && typeof children.type === 'string' && WRAPPER_TAGS.has(children.type);
  const control =
    isValidElement(children) && !isWrapper
      ? cloneElement(children as ReactElement<Record<string, unknown>>, {
          id: htmlFor,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy,
        })
      : children;

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
          {label}
          {required ? (
            <span className="ml-0.5 text-error" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {labelAction}
      </div>
      {control}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-[13px] font-medium text-error-foreground">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-[13px] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Small inline message block for form-level errors and notices. */
export function FormAlert({
  tone = 'error',
  children,
  className,
}: {
  tone?: 'error' | 'success' | 'info' | 'warning';
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    error: 'border-error/25 bg-error-soft text-error-foreground',
    success: 'border-success/25 bg-success-soft text-success-foreground',
    info: 'border-info/25 bg-info-soft text-info-foreground',
    warning: 'border-warning/25 bg-warning-soft text-warning-foreground',
  } as const;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('rounded-field border px-3.5 py-2.5 text-sm leading-relaxed', tones[tone], className)}
    >
      {children}
    </div>
  );
}
