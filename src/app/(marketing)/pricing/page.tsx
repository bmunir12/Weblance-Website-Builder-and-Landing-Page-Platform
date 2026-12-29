import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Minus } from 'lucide-react';
import { PlanCard } from '@/components/marketing/plan-card';
import { buttonVariants } from '@/components/ui/button';
import { db } from '@/lib/db';
import { formatLimit, serializePlan, UNLIMITED, type PlanLimits } from '@/lib/plans';
import { formatBytes } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Weblance pricing: start free, then choose Starter, Pro or Agency for more pages, custom domains, AI credits, A/B testing and client workspaces.',
};

const FAQS = [
  {
    question: 'Is there really a free plan?',
    answer:
      'Yes. The Free plan is free forever and includes two websites with up to five pages each, free templates, a Weblance subdomain and 100 MB of storage. No credit card is required to sign up.',
  },
  {
    question: 'Can I switch plans at any time?',
    answer:
      'Yes. Every organization starts on the Free plan and can move to a higher plan whenever your needs grow. When you downgrade, existing content is kept, but new resources beyond the plan limits cannot be added until you are back within the limits.',
  },
  {
    question: 'What happens when I reach a plan limit?',
    answer:
      'Weblance checks your plan limits on the server before creating workspaces, accepting new members or uploading assets. If you are at a limit you will see a clear message explaining which limit was reached and which plan includes more.',
  },
  {
    question: 'Do you offer annual billing?',
    answer:
      'Yes. Annual billing is available on Starter, Pro and Agency and saves you up to two months compared to paying monthly. Prices are shown in US dollars.',
  },
  {
    question: 'What is included in every plan?',
    answer:
      'Every plan includes secure authentication with optional two-factor authentication, organizations and workspaces, role-based permissions, invitations, an audit log, notification preferences and SSL on published sites.',
  },
];

const COMPARISON_ROWS: Array<{
  label: string;
  value: (limits: PlanLimits) => string | boolean;
}> = [
  { label: 'Workspaces', value: (limits) => formatLimit(limits.maxWorkspaces, 'workspaces') },
  { label: 'Websites', value: (limits) => formatLimit(limits.maxWebsites, 'websites') },
  { label: 'Pages per website', value: (limits) => formatLimit(limits.maxPagesPerWebsite, 'pages') },
  { label: 'Team members', value: (limits) => formatLimit(limits.maxMembers, 'members') },
  {
    label: 'Storage',
    value: (limits) => (limits.maxStorageMb === UNLIMITED ? 'Unlimited' : formatBytes(limits.maxStorageMb * 1024 * 1024, 0)),
  },
  { label: 'Forms', value: (limits) => formatLimit(limits.maxForms, 'forms') },
  { label: 'Leads', value: (limits) => formatLimit(limits.maxLeads, 'leads') },
  {
    label: 'AI credits / month',
    value: (limits) => (limits.maxAiCredits > 0 ? limits.maxAiCredits.toLocaleString('en-US') : '—'),
  },
  { label: 'Custom domain', value: (limits) => limits.customDomain },
  { label: 'Premium templates', value: (limits) => limits.premiumTemplates },
  { label: 'Remove Weblance branding', value: (limits) => limits.removeBranding },
  { label: 'A/B testing', value: (limits) => limits.abTesting },
  { label: 'AI generation', value: (limits) => limits.aiGeneration },
  { label: 'White-label features', value: (limits) => limits.whiteLabel },
  { label: 'Priority support', value: (limits) => limits.prioritySupport },
];

export default async function PricingPage() {
  const planRows = await db.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
  const plans = planRows.map((plan) => ({
    ...serializePlan(plan),
    trialDays: plan.trialDays,
    isFeatured: plan.isFeatured,
  }));

  return (
    <>
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-hero-from via-hero-via to-hero-to text-white">
        <div className="absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="mx-auto w-full max-w-7xl px-4 pb-28 pt-20 text-center sm:px-6 lg:px-8 lg:pt-24">
          <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            Pricing
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Start free. Upgrade when you are ready to grow.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg">
            Transparent plans with real limits, no hidden fees and the same security features on every tier.
          </p>
        </div>
      </section>

      <section className="relative -mt-16 pb-20">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          {plans.length === 0 ? (
            <div className="rounded-section border border-border bg-surface p-10 text-center shadow-card">
              <p className="font-display text-lg font-bold text-foreground">Plans are being prepared</p>
              <p className="mt-2 text-sm text-muted-foreground">
                The plan catalogue has not been seeded yet. Run the database seed to publish pricing.
              </p>
            </div>
          ) : (
            <div className="grid items-stretch gap-5 pt-2 md:grid-cols-2 xl:grid-cols-4">
              {plans.map((plan) => (
                <PlanCard key={plan.slug} plan={plan} />
              ))}
            </div>
          )}
          <p className="mx-auto mt-8 max-w-2xl text-center text-sm leading-relaxed text-muted-foreground">
            Prices in USD. Every new organization starts on the Free plan and can change plans from{' '}
            <span className="font-medium text-foreground">Settings → Billing</span>. Annual billing saves up to two
            months.
          </p>
        </div>
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Compare plans</span>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              Find the right plan for your work
            </h2>
          </div>

          {plans.length > 0 ? (
            // `relative` keeps the wide comparison table's overflow inside the scroll container.
            <div className="relative mt-10 overflow-x-auto rounded-section border border-border bg-surface shadow-card">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <caption className="sr-only">Plan comparison by limits and features</caption>
                <thead>
                  <tr className="border-b border-border bg-background/60">
                    <th scope="col" className="px-5 py-4 font-display text-sm font-bold text-foreground">
                      Feature
                    </th>
                    {plans.map((plan) => (
                      <th key={plan.slug} scope="col" className="px-5 py-4 text-center">
                        <span className="block font-display text-sm font-bold text-foreground">{plan.name}</span>
                        <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
                          {plan.priceMonthly === 0 ? '$0' : `$${(plan.priceMonthly / 100).toFixed(0)}/mo`}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON_ROWS.map((row, index) => (
                    <tr key={row.label} className={index % 2 === 1 ? 'bg-background/40' : undefined}>
                      <th scope="row" className="border-t border-border px-5 py-3.5 font-medium text-foreground">
                        {row.label}
                      </th>
                      {plans.map((plan) => {
                        const value = row.value(plan.limits);
                        return (
                          <td key={plan.slug} className="border-t border-border px-5 py-3.5 text-center text-muted-foreground">
                            {typeof value === 'boolean' ? (
                              value ? (
                                <>
                                  <Check className="mx-auto size-4 text-success" aria-hidden="true" />
                                  <span className="sr-only">Included</span>
                                </>
                              ) : (
                                <>
                                  <Minus className="mx-auto size-4 text-subtle-foreground" aria-hidden="true" />
                                  <span className="sr-only">Not included</span>
                                </>
                              )
                            ) : (
                              <span className="text-foreground">{value}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>

      <section className="mx-auto w-full max-w-4xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="text-center">
          <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Questions</span>
          <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Pricing questions, answered
          </h2>
        </div>
        <div className="mt-10 space-y-3">
          {FAQS.map((faq, index) => (
            <details
              key={faq.question}
              className="group rounded-card border border-border bg-surface p-5 shadow-card open:border-primary/40"
              open={index === 0}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-[15px] font-bold text-foreground [&::-webkit-details-marker]:hidden">
                {faq.question}
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-hover text-muted-foreground transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{faq.answer}</p>
            </details>
          ))}
        </div>
        <div className="mt-12 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/register" className={buttonVariants({ size: 'lg' })}>
            Get started free
            <ArrowRight aria-hidden="true" />
          </Link>
          <Link href="/faq" className={buttonVariants({ variant: 'secondary', size: 'lg' })}>
            Read the full FAQ
          </Link>
        </div>
      </section>
    </>
  );
}
