import { UNLIMITED } from '@/lib/plans';
import { cn } from '@/lib/utils';

/**
 * Plan usage meter. Values are always real counters provided by the caller;
 * `limit === -1` (UNLIMITED) renders as "Unlimited".
 */
export function UsageMeter({
  label,
  used,
  limit,
  formatValue = (value) => value.toLocaleString('en-US'),
  className,
}: {
  label: string;
  used: number;
  limit: number;
  formatValue?: (value: number) => string;
  className?: string;
}) {
  const unlimited = limit === UNLIMITED || limit < 0;
  const percent = unlimited || limit === 0 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const barColor = percent >= 100 ? 'bg-error' : percent >= 80 ? 'bg-warning' : 'bg-primary';

  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-muted-foreground">
          <span className="font-semibold text-foreground">{formatValue(used)}</span>
          {unlimited ? ' / Unlimited' : ` / ${formatValue(limit)}`}
        </span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-surface-hover"
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuemin={0}
        aria-valuemax={unlimited ? undefined : 100}
        aria-valuenow={unlimited ? undefined : percent}
        aria-valuetext={unlimited ? `${formatValue(used)} used, unlimited` : `${formatValue(used)} of ${formatValue(limit)} used`}
      >
        {!unlimited ? <div className={cn('h-full rounded-full transition-[width]', barColor)} style={{ width: `${percent}%` }} /> : null}
      </div>
    </div>
  );
}
