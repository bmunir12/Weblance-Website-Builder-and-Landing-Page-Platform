import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-card border border-border bg-surface shadow-card', className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 p-5 pb-0 sm:p-6 sm:pb-0', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('font-display text-base font-bold leading-snug text-foreground', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm leading-relaxed text-muted-foreground', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 sm:p-6', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-wrap items-center gap-3 border-t border-border px-5 py-4 sm:px-6', className)}
      {...props}
    />
  );
}

/** Consistently spaced header + content card used across settings and forms. */
export function SectionCard({
  title,
  description,
  actions,
  children,
  footer,
  tone = 'default',
  className,
  contentClassName,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  tone?: 'default' | 'danger';
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn(tone === 'danger' && 'border-error/30', className)}>
      <div className="flex flex-col gap-3 p-5 pb-0 sm:flex-row sm:items-start sm:justify-between sm:p-6 sm:pb-0">
        <div className="min-w-0 space-y-1">
          <h2 className={cn('font-display text-base font-bold leading-snug', tone === 'danger' ? 'text-error-foreground' : 'text-foreground')}>
            {title}
          </h2>
          {description ? <div className="text-sm leading-relaxed text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className={cn('p-5 sm:p-6', contentClassName)}>{children}</div>
      {footer ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4 sm:px-6">{footer}</div>
      ) : null}
    </Card>
  );
}
