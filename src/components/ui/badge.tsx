import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info' | 'outline' | 'cyan';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-hover text-muted-foreground',
  primary: 'bg-primary-soft text-primary-soft-foreground',
  success: 'bg-success-soft text-success-foreground',
  warning: 'bg-warning-soft text-warning-foreground',
  error: 'bg-error-soft text-error-foreground',
  info: 'bg-info-soft text-info-foreground',
  cyan: 'bg-cyan-soft text-cyan-foreground',
  outline: 'border border-border bg-transparent text-muted-foreground',
};

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-control px-2 py-0.5 text-xs font-semibold leading-5',
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Maps common domain statuses to badge tones so lists stay visually consistent. */
export function statusTone(status: string): BadgeTone {
  switch (status.toUpperCase()) {
    case 'ACTIVE':
    case 'PUBLISHED':
    case 'SUCCEEDED':
    case 'ACCEPTED':
    case 'OWNER':
      return 'success';
    case 'SUSPENDED':
    case 'FAILED':
    case 'CANCELLED':
    case 'EXPIRED':
    case 'PAST_DUE':
      return 'error';
    case 'PENDING':
    case 'TRIALING':
    case 'DRAFT':
    case 'ADMIN':
    case 'WARNING':
      return 'warning';
    case 'ARCHIVED':
      return 'neutral';
    default:
      return 'info';
  }
}
