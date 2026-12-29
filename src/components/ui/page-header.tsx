import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Consistent page title block for app pages. */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0 space-y-1">
        {eyebrow ? <div className="text-[13px] font-semibold text-primary">{eyebrow}</div> : null}
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">{title}</h1>
        {description ? <div className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
