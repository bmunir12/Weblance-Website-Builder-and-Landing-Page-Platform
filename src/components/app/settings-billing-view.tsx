'use client';

import Link from 'next/link';
import { Check, CreditCard, Info, Minus, RefreshCw, Sparkles } from 'lucide-react';
import { useSession } from '@/components/app/session-provider';
import { Badge, statusTone } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { UsageMeter } from '@/components/ui/usage-meter';
import { useApi } from '@/lib/client/hooks';
import type { PlanLimits, PlanSummary } from '@/lib/plans';
import { cn, formatBytes, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';

interface BillingResponse {
  billing: {
    plan: PlanSummary;
    subscription: {
      id: string;
      status: string;
      interval: string;
      currentPeriodStart: string;
      currentPeriodEnd: string;
      trialEndsAt: string | null;
      cancelAtPeriodEnd: boolean;
      provider: string;
    } | null;
    limits: PlanLimits;
    usage: {
      workspaces: number;
      members: number;
      websites: number;
      storageBytes: number;
      forms: number;
      leads: number;
      domains: number;
    };
  };
  plans: PlanSummary[];
}

const FEATURE_FLAGS: Array<{ key: keyof PlanLimits; label: string }> = [
  { key: 'customDomain', label: 'Custom domains' },
  { key: 'removeBranding', label: 'Remove Weblance branding' },
  { key: 'premiumTemplates', label: 'Premium templates' },
  { key: 'abTesting', label: 'A/B testing' },
  { key: 'aiGeneration', label: 'AI website generation' },
  { key: 'whiteLabel', label: 'White-label client features' },
  { key: 'prioritySupport', label: 'Priority support' },
];

function limitText(value: number, unit: string): string {
  return value === -1 ? `Unlimited ${unit}` : `${value.toLocaleString('en-US')} ${unit}`;
}

export function BillingView() {
  const { context, can } = useSession();
  const orgId = context.activeOrganizationId;
  const { data, error, loading, reload } = useApi<BillingResponse>(
    orgId && can('billing:read') ? `/api/organizations/${orgId}/billing` : null,
  );

  const canReadBilling = can('billing:read');

  return (
    <div className="space-y-6" data-testid="settings-billing">
      <PageHeader
        title="Billing & plan"
        description="Your current plan, real usage counters and the full plan catalogue. All numbers are computed live from your organization's records."
        actions={
          <>
            <Link href="/pricing" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              Compare plans
            </Link>
            <Button variant="ghost" size="iconSm" onClick={reload} aria-label="Refresh billing information" loading={loading && Boolean(data)}>
              {!(loading && Boolean(data)) ? <RefreshCw aria-hidden="true" /> : null}
            </Button>
          </>
        }
      />

      {!canReadBilling ? (
        <EmptyState
          icon={CreditCard}
          title="Billing is restricted"
          description="Your role does not include access to billing information. Ask an owner or administrator if you need to see the plan and usage."
        />
      ) : loading && !data ? (
        <div className="space-y-6" aria-hidden="true">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="skeleton h-64 rounded-card" />
            <div className="skeleton h-64 rounded-card" />
          </div>
          <div className="skeleton h-72 rounded-card" />
        </div>
      ) : error || !data ? (
        <EmptyState
          icon={RefreshCw}
          title="We couldn't load billing information"
          description={error ?? 'Please try again.'}
          action={
            <Button variant="secondary" size="sm" onClick={reload}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          <FormAlert tone="info">
            <span className="inline-flex items-start gap-2">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Online checkout is not enabled in this build. Every organization starts on the Free plan; plan limits,
                usage and subscription state below are read from persisted records, not simulated.
              </span>
            </span>
          </FormAlert>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Current plan */}
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Current plan</CardTitle>
                  <CardDescription>The plan that governs limits for {context.activeOrganization?.name}.</CardDescription>
                </div>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
                  <CreditCard className="size-4" aria-hidden="true" />
                </span>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="font-display text-3xl font-extrabold tracking-tight text-foreground">{data.billing.plan.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{data.billing.plan.description}</p>
                  </div>
                  <p className="text-right">
                    <span className="font-display text-2xl font-extrabold text-foreground">
                      {data.billing.plan.priceMonthly === 0 ? 'Free' : formatCurrency(data.billing.plan.priceMonthly, data.billing.plan.currency)}
                    </span>
                    {data.billing.plan.priceMonthly > 0 ? <span className="block text-xs text-muted-foreground">per month</span> : null}
                  </p>
                </div>

                <dl className="divide-y divide-border rounded-card border border-border bg-background text-sm">
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Subscription status</dt>
                    <dd>
                      {data.billing.subscription ? (
                        <Badge tone={statusTone(data.billing.subscription.status)}>
                          {data.billing.subscription.status.toLowerCase().replace(/_/g, ' ')}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">No subscription</Badge>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Billing interval</dt>
                    <dd className="font-medium capitalize text-foreground">
                      {data.billing.subscription ? data.billing.subscription.interval.toLowerCase() : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-muted-foreground">
                      {data.billing.subscription?.cancelAtPeriodEnd ? 'Access ends' : 'Current period ends'}
                    </dt>
                    <dd className="font-medium text-foreground">
                      {data.billing.subscription ? formatDate(data.billing.subscription.currentPeriodEnd) : '—'}
                    </dd>
                  </div>
                  {data.billing.subscription?.trialEndsAt ? (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Trial ends</dt>
                      <dd className="font-medium text-foreground">{formatDateTime(data.billing.subscription.trialEndsAt)}</dd>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-muted-foreground">Managed via</dt>
                    <dd className="font-medium capitalize text-foreground">{data.billing.subscription?.provider ?? '—'}</dd>
                  </div>
                </dl>

                <div>
                  <p className="mb-2 text-[13px] font-semibold text-foreground">Included features</p>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {FEATURE_FLAGS.map((flag) => {
                      const enabled = Boolean(data.billing.limits[flag.key]);
                      return (
                        <li key={flag.key} className={cn('flex items-center gap-2 text-[13px]', enabled ? 'text-foreground' : 'text-subtle-foreground')}>
                          <span
                            className={cn(
                              'flex size-5 shrink-0 items-center justify-center rounded-full',
                              enabled ? 'bg-success-soft text-success-foreground' : 'bg-surface-hover text-subtle-foreground',
                            )}
                          >
                            {enabled ? <Check className="size-3" strokeWidth={3} aria-hidden="true" /> : <Minus className="size-3" aria-hidden="true" />}
                          </span>
                          {flag.label}
                          <span className="sr-only">{enabled ? '(included)' : '(not included)'}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </CardContent>
            </Card>

            {/* Usage */}
            <Card>
              <CardHeader>
                <CardTitle>Usage this period</CardTitle>
                <CardDescription>Live counters against the limits of the {data.billing.plan.name} plan.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <UsageMeter label="Workspaces" used={data.billing.usage.workspaces} limit={data.billing.limits.maxWorkspaces} />
                <UsageMeter label="Team members" used={data.billing.usage.members} limit={data.billing.limits.maxMembers} />
                <UsageMeter label="Websites" used={data.billing.usage.websites} limit={data.billing.limits.maxWebsites} />
                <UsageMeter
                  label="Storage"
                  used={data.billing.usage.storageBytes}
                  limit={data.billing.limits.maxStorageMb * 1024 * 1024}
                  formatValue={(value) => formatBytes(value)}
                />
                <UsageMeter label="Forms" used={data.billing.usage.forms} limit={data.billing.limits.maxForms} />
                <UsageMeter label="Leads" used={data.billing.usage.leads} limit={data.billing.limits.maxLeads} />
                <div className="grid gap-2 border-t border-border pt-4 text-[13px] text-muted-foreground sm:grid-cols-2">
                  <p>Pages per website: <span className="font-medium text-foreground">{limitText(data.billing.limits.maxPagesPerWebsite, 'pages')}</span></p>
                  <p>Bandwidth: <span className="font-medium text-foreground">{limitText(data.billing.limits.maxBandwidthMb, 'MB')}</span></p>
                  <p>Custom domains: <span className="font-medium text-foreground">{limitText(data.billing.usage.domains, 'connected')}</span></p>
                  <p>AI credits / month: <span className="font-medium text-foreground">{limitText(data.billing.limits.maxAiCredits, 'credits')}</span></p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Plan catalogue */}
          <section aria-labelledby="plan-catalogue-heading" className="space-y-4">
            <div>
              <h2 id="plan-catalogue-heading" className="font-display text-lg font-bold text-foreground">
                Plan catalogue
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Published plans and what each one includes. Paid plans cannot be purchased in this build.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {data.plans.map((plan) => {
                const current = plan.slug === data.billing.plan.slug;
                return (
                  <div
                    key={plan.id}
                    className={cn(
                      'flex flex-col rounded-card border bg-surface p-5 shadow-card',
                      current ? 'border-primary ring-2 ring-primary/15' : 'border-border',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-foreground">{plan.name}</h3>
                      {current ? (
                        <Badge tone="primary">
                          <Sparkles className="size-3" aria-hidden="true" /> Current
                        </Badge>
                      ) : plan.slug === 'pro' ? (
                        <Badge tone="cyan">Popular</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[13px] text-muted-foreground">{plan.tagline}</p>
                    <p className="mt-4 font-display text-2xl font-extrabold tracking-tight text-foreground">
                      {plan.priceMonthly === 0 ? 'Free' : formatCurrency(plan.priceMonthly, plan.currency)}
                      {plan.priceMonthly > 0 ? <span className="text-xs font-medium text-muted-foreground"> /mo</span> : null}
                    </p>
                    <p className="mt-0.5 text-xs text-subtle-foreground">
                      {plan.priceAnnual > 0 ? `${formatCurrency(plan.priceAnnual, plan.currency)} billed yearly` : 'Free forever'}
                    </p>
                    <ul className="mt-4 flex-1 space-y-1.5">
                      {plan.features.slice(0, 6).map((feature) => (
                        <li key={feature} className="flex items-start gap-2 text-[13px] leading-snug text-foreground">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-success-foreground" aria-hidden="true" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                      {limitText(plan.limits.maxWebsites, 'websites')} · {limitText(plan.limits.maxMembers, 'members')} ·{' '}
                      {limitText(plan.limits.maxStorageMb, 'MB storage')}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
