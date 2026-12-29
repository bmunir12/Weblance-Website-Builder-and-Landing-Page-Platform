import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const ICON_TONES = {
  default: 'bg-surface-hover text-muted-foreground',
  primary: 'bg-primary-soft text-primary-soft-foreground',
  success: 'bg-success-soft text-success-foreground',
  cyan: 'bg-cyan-soft text-cyan-foreground',
  info: 'bg-info-soft text-info-foreground',
  warning: 'bg-warning-soft text-warning-foreground',
} as const;

/** Compact metric card used on dashboards and admin overviews. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'primary',
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: keyof typeof ICON_TONES;
  className?: string;
}) {
  return (
    <div className={cn('rounded-card border border-border bg-surface p-4 shadow-card sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        {Icon ? (
          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-control', ICON_TONES[tone])}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <p className="mt-2 font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">{value}</p>
      {hint ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
