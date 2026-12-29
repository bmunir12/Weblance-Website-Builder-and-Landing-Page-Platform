import Link from 'next/link';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import type { PlanSummary } from '@/lib/plans';
import { cn, formatCurrency } from '@/lib/utils';

export interface PlanCardData extends PlanSummary {
  trialDays?: number;
  isFeatured?: boolean;
}

/** Plan card used on the marketing pricing page and inside the billing settings. */
export function PlanCard({
  plan,
  currentSlug,
  ctaHref,
  className,
}: {
  plan: PlanCardData;
  currentSlug?: string;
  ctaHref?: string;
  className?: string;
}) {
  const isCurrent = currentSlug === plan.slug;
  const isFree = plan.priceMonthly === 0;
  const annualMonthlyEquivalent = Math.round(plan.priceAnnual / 12);
  const annualSaving = plan.priceMonthly * 12 - plan.priceAnnual;
  const href = ctaHref ?? `/register?plan=${encodeURIComponent(plan.slug)}`;

  return (
    <div
      className={cn(
        'relative flex h-full flex-col rounded-section border bg-surface p-6 shadow-card transition-shadow hover:shadow-pop',
        plan.isFeatured ? 'border-primary ring-2 ring-primary/25' : 'border-border',
        className,
      )}
      data-testid={`plan-card-${plan.slug}`}
    >
      {plan.isFeatured ? (
        <Badge tone="primary" className="absolute -top-3 left-6">
          Most popular
        </Badge>
      ) : null}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-foreground">{plan.name}</h3>
          {isCurrent ? <Badge tone="success">Current plan</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">{plan.tagline}</p>
      </div>

      <div className="mt-5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-4xl font-extrabold tracking-tight text-foreground">
            {formatCurrency(plan.priceMonthly, plan.currency)}
          </span>
          <span className="text-sm text-muted-foreground">/month</span>
        </div>
        {isFree ? (
          <p className="mt-1.5 text-[13px] text-muted-foreground">Free forever. No card required.</p>
        ) : (
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            or {formatCurrency(plan.priceAnnual, plan.currency)}/year
            {annualSaving > 0 ? (
              <span className="ml-1 font-medium text-success-foreground">
                (save {formatCurrency(annualSaving, plan.currency)})
              </span>
            ) : null}
            <span className="sr-only"> (annual equivalent {formatCurrency(annualMonthlyEquivalent, plan.currency)} per month)</span>
          </p>
        )}
        {plan.trialDays ? <p className="mt-1 text-[13px] font-medium text-primary">{plan.trialDays}-day free trial</p> : null}
      </div>

      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{plan.description}</p>

      <ul className="mt-5 flex-1 space-y-2.5" aria-label={`${plan.name} plan features`}>
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5 text-sm text-foreground">
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-foreground">
              <Check className="size-3" strokeWidth={3} aria-hidden="true" />
            </span>
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        {isCurrent ? (
          <span className={cn(buttonVariants({ variant: 'secondary' }), 'w-full pointer-events-none opacity-80')} aria-disabled="true">
            Your current plan
          </span>
        ) : (
          <Link href={href} className={cn(buttonVariants({ variant: plan.isFeatured ? 'primary' : 'secondary' }), 'w-full')}>
            {isFree ? 'Start for free' : `Choose ${plan.name}`}
          </Link>
        )}
      </div>
    </div>
  );
}
