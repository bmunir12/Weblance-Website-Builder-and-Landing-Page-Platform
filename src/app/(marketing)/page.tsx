import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ClipboardList,
  FlaskConical,
  LayoutTemplate,
  Lock,
  MousePointerClick,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { PlanCard } from '@/components/marketing/plan-card';
import { db } from '@/lib/db';
import { serializePlan } from '@/lib/plans';
import { cn } from '@/lib/utils';

const FEATURES = [
  {
    icon: MousePointerClick,
    title: 'Visual website builder',
    description:
      'Compose pixel-perfect pages on a flexible canvas with reusable sections, global design tokens and breakpoint-aware layouts.',
  },
  {
    icon: Sparkles,
    title: 'AI website generation',
    description:
      'Describe your business and get a complete, on-brand draft with copy, sections and imagery in seconds — then make it yours.',
  },
  {
    icon: LayoutTemplate,
    title: 'Templates for every goal',
    description:
      'Start from conversion-focused templates for landing pages, SaaS, agencies, e-commerce and local businesses.',
  },
  {
    icon: FlaskConical,
    title: 'A/B testing built in',
    description:
      'Test headlines, layouts and offers, track conversions and ship the variation that wins — without extra tooling.',
  },
  {
    icon: ClipboardList,
    title: 'Forms & lead management',
    description:
      'Capture, qualify and follow up on leads with native forms, submission inboxes and a lightweight pipeline.',
  },
  {
    icon: Users,
    title: 'Teams, roles & clients',
    description:
      'Organizations, workspaces and six granular roles keep every client, brand and campaign cleanly separated.',
  },
];

const SECURITY_ITEMS = [
  'Two-factor authentication & recovery codes',
  'Active session management',
  'Sign-in history with device details',
  'Role-based access control',
  'Organization audit log',
  'Encrypted two-factor secrets',
  'Bcrypt password hashing',
  'Email verification on every account',
];

const STEPS = [
  {
    number: '01',
    title: 'Create your workspace',
    description:
      'Sign up, verify your email and create an organization. Invite teammates with the exact role they need — Owner, Admin, Editor, Designer, Marketer or Viewer.',
  },
  {
    number: '02',
    title: 'Design & generate',
    description:
      'Pick a template or describe your idea and let AI draft it. Fine-tune the layout, brand colors, typography and copy in the visual editor.',
  },
  {
    number: '03',
    title: 'Publish & grow',
    description:
      'Go live on a Weblance subdomain or your own custom domain, collect leads with forms and improve conversion with A/B tests and analytics.',
  },
];

const STATS = [
  { value: '6', label: 'granular team roles' },
  { value: '4', label: 'plans starting at $0' },
  { value: '2FA', label: 'with recovery codes' },
  { value: 'SSO', label: 'Google & Microsoft' },
];

function HeroMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[560px]" aria-hidden="true">
      <div className="absolute -inset-8 rounded-[40px] bg-gradient-to-tr from-primary/50 via-indigo/30 to-cyan/30 blur-3xl" />
      <div className="relative overflow-hidden rounded-section border border-white/15 bg-[#0C1226]/95 shadow-2xl">
        {/* Browser chrome */}
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          <span className="size-2.5 rounded-full bg-[#FF6B6B]/80" />
          <span className="size-2.5 rounded-full bg-[#FFD166]/80" />
          <span className="size-2.5 rounded-full bg-[#6EE7B7]/80" />
          <div className="ml-3 flex h-7 flex-1 items-center gap-2 rounded-control bg-white/[0.06] px-2.5 text-[11px] font-medium text-white/60">
            <Lock className="size-3" />
            <span className="truncate">acme.weblance.app</span>
          </div>
          <span className="hidden items-center gap-1 rounded-control bg-emerald-400/15 px-2 py-1 text-[10px] font-semibold text-emerald-300 sm:inline-flex">
            Published
          </span>
        </div>

        {/* Canvas preview */}
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="size-5 rounded-md bg-gradient-to-br from-primary to-cyan" />
              <span className="h-2 w-14 rounded-full bg-white/25" />
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden h-2 w-10 rounded-full bg-white/15 sm:block" />
              <span className="hidden h-2 w-10 rounded-full bg-white/15 sm:block" />
              <span className="h-6 w-16 rounded-control bg-primary shadow-[0_4px_14px_rgba(118,87,246,0.5)]" />
            </div>
          </div>

          <div className="relative overflow-hidden rounded-card border border-white/10 bg-gradient-to-br from-[#1A1F4A] via-[#231B57] to-[#0E1633] p-5 sm:p-6">
            <div className="absolute -right-10 -top-10 size-36 rounded-full bg-cyan/20 blur-2xl" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-white/80">
              <Sparkles className="size-3 text-cyan" />
              New · AI page draft
            </span>
            <p className="mt-3 font-display text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl">
              Your next landing page,
              <br />
              <span className="bg-gradient-to-r from-[#C4B5FD] to-[#67E8F9] bg-clip-text text-transparent">live in minutes.</span>
            </p>
            <div className="mt-3 space-y-1.5">
              <span className="block h-1.5 w-11/12 rounded-full bg-white/15" />
              <span className="block h-1.5 w-2/3 rounded-full bg-white/10" />
            </div>
            <div className="mt-4 flex items-center gap-2">
              <span className="inline-flex h-7 items-center rounded-control bg-white px-3 text-[11px] font-semibold text-[#10172A]">
                Start free
              </span>
              <span className="inline-flex h-7 items-center rounded-control border border-white/20 px-3 text-[11px] font-medium text-white/80">
                Book a demo
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Fast', tone: 'bg-primary/25 text-[#C4B5FD]' },
              { label: 'Responsive', tone: 'bg-cyan/20 text-[#67E8F9]' },
              { label: 'SEO-ready', tone: 'bg-emerald-400/20 text-emerald-300' },
            ].map((tile) => (
              <div key={tile.label} className="rounded-card border border-white/10 bg-white/[0.04] p-3">
                <span className={cn('inline-flex rounded-control px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', tile.tone)}>
                  {tile.label}
                </span>
                <span className="mt-2 block h-1.5 w-full rounded-full bg-white/20" />
                <span className="mt-1.5 block h-1.5 w-2/3 rounded-full bg-white/10" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Floating cards */}
      <div className="absolute -bottom-5 -left-3 hidden w-52 rounded-card border border-white/15 bg-white p-3.5 text-[#172033] shadow-2xl sm:block">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-full bg-[#E6F6EE] text-[#0D7048]">
            <Check className="size-4" strokeWidth={3} />
          </span>
          <div>
            <p className="text-[13px] font-bold leading-tight">Published successfully</p>
            <p className="text-[11px] text-[#68758B]">SSL certificate active</p>
          </div>
        </div>
      </div>
      <div className="absolute -right-2 -top-5 hidden items-center gap-2 rounded-card border border-white/15 bg-white px-3 py-2 text-[#172033] shadow-2xl md:flex">
        <span className="flex -space-x-1.5">
          <span className="flex size-6 items-center justify-center rounded-full bg-[#7657F6] text-[9px] font-bold text-white ring-2 ring-white">AM</span>
          <span className="flex size-6 items-center justify-center rounded-full bg-[#22D3EE] text-[9px] font-bold text-[#0E3A44] ring-2 ring-white">JK</span>
          <span className="flex size-6 items-center justify-center rounded-full bg-[#A7F3D0] text-[9px] font-bold text-[#0F5132] ring-2 ring-white">RS</span>
        </span>
        <span className="text-[11px] font-semibold">A workspace built for teams</span>
      </div>
    </div>
  );
}

export default async function HomePage() {
  const planRows = await db.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' }, take: 4 });
  const plans = planRows.map((plan) => ({
    ...serializePlan(plan),
    trialDays: plan.trialDays,
    isFeatured: plan.isFeatured,
  }));

  return (
    <>
      {/* ---------------------------------------------------------------- Hero */}
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-hero-from via-hero-via to-hero-to text-white">
        <div className="absolute inset-0 -z-10 bg-grid opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent_92%)]" />
        <div className="absolute -left-32 top-10 -z-10 size-[420px] rounded-full bg-primary/35 blur-3xl" />
        <div className="absolute -right-24 bottom-0 -z-10 size-[380px] rounded-full bg-cyan/20 blur-3xl" />

        <div className="mx-auto grid w-full max-w-7xl items-center gap-14 px-4 pb-24 pt-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:px-8 lg:pb-32 lg:pt-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur">
              <Sparkles className="size-3.5 text-cyan" aria-hidden="true" />
              The all-in-one website builder &amp; landing page platform
            </span>
            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Create. Design. Publish.
              <br />
              <span className="bg-gradient-to-r from-[#C4B5FD] via-[#A5B4FC] to-[#67E8F9] bg-clip-text text-transparent">
                Without Limits.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/75 sm:text-lg">
              Weblance is where founders, marketers and agencies design landing pages, launch full websites and grow
              conversions — with AI generation, built-in A/B testing and team-ready workspaces.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/register"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-field bg-white px-6 text-[15px] font-semibold text-[#10172A] transition-colors hover:bg-[#EFECFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Start building free
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/features"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-field border border-white/20 bg-white/5 px-6 text-[15px] font-semibold text-white backdrop-blur transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Explore features
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/70">
              {['Free plan forever', 'No credit card required', 'Set up in minutes'].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="size-4 text-[#6EE7B7]" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <HeroMockup />
        </div>
      </section>

      {/* --------------------------------------------------------------- Stats */}
      <section aria-label="Platform highlights" className="border-b border-border bg-surface">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-2 divide-x divide-border px-4 sm:px-6 md:grid-cols-4 lg:px-8">
          {STATS.map((stat, index) => (
            <div
              key={stat.label}
              className={cn(
                'flex flex-col items-center gap-1 px-4 py-8 text-center',
                index >= 2 && 'border-t border-border md:border-t-0',
              )}
            >
              <span className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{stat.value}</span>
              <span className="text-sm text-muted-foreground">{stat.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ Features */}
      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Everything you need</span>
          <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            One platform from first idea to live page
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Stop stitching together a page builder, a form tool, an analytics script and a testing plugin. Weblance brings
            the whole workflow together.
          </p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <article
              key={feature.title}
              className="group rounded-section border border-border bg-surface p-6 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop"
            >
              <span className="flex size-11 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground transition-colors group-hover:bg-primary group-hover:text-white">
                <feature.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-base font-bold text-foreground">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------- Security & teams */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-24">
          <div>
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Built for real teams</span>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              Serious about security, organized for collaboration
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Every Weblance account is protected by modern authentication and every organization is isolated at the
              database level. Invite your team with confidence: access is checked on the server for every request.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                'Organizations and workspaces keep clients and brands separate',
                'Six roles: Owner, Administrator, Editor, Designer, Marketer, Viewer',
                'Secure email invitations, ownership transfer and full audit history',
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm font-medium text-foreground">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-foreground">
                    <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className={buttonVariants({ size: 'md' })}>
                Create your workspace
                <ArrowRight aria-hidden="true" />
              </Link>
              <Link href="/features" className={buttonVariants({ variant: 'secondary', size: 'md' })}>
                See all features
              </Link>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-4 -z-10 rounded-[28px] bg-gradient-to-br from-primary/15 via-transparent to-cyan/15 blur-2xl" />
            <div className="rounded-section border border-border bg-background p-2 shadow-card">
              <div className="flex items-center justify-between px-4 pb-3 pt-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-card bg-navy text-white">
                    <ShieldCheck className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-bold text-foreground">Account protection</p>
                    <p className="text-xs text-muted-foreground">Included on every plan</p>
                  </div>
                </div>
                <Badge tone="success">Available today</Badge>
              </div>
              <ul className="grid gap-2 p-3 sm:grid-cols-2">
                {SECURITY_ITEMS.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 rounded-card border border-border bg-surface px-3.5 py-3 text-[13px] font-medium leading-snug text-foreground"
                  >
                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
                      <Check className="size-2.5" strokeWidth={3.5} aria-hidden="true" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- How it works */}
      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">How it works</span>
          <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            From idea to published page in three steps
          </h2>
        </div>
        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((step) => (
            <li key={step.number} className="relative overflow-hidden rounded-section border border-border bg-surface p-6 shadow-card">
              <span className="font-mono text-sm font-semibold text-primary">{step.number}</span>
              <span className="pointer-events-none absolute -right-2 -top-3 font-display text-7xl font-extrabold text-primary/5" aria-hidden="true">
                {step.number}
              </span>
              <h3 className="mt-3 font-display text-lg font-bold text-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ------------------------------------------------------------- Pricing */}
      {plans.length > 0 ? (
        <section className="border-y border-border bg-surface">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
            <div className="mx-auto max-w-2xl text-center">
              <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Pricing</span>
              <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                Simple pricing that grows with you
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                Start free and upgrade when you need custom domains, more pages, AI credits or client workspaces.
              </p>
            </div>
            <div className="mt-12 grid items-stretch gap-5 pt-2 md:grid-cols-2 xl:grid-cols-4">
              {plans.map((plan) => (
                <PlanCard key={plan.slug} plan={plan} />
              ))}
            </div>
            <p className="mt-8 text-center text-sm text-muted-foreground">
              <Link href="/pricing" className="font-semibold text-primary underline-offset-4 hover:underline">
                Compare every plan in detail →
              </Link>
            </p>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------------- CTA band */}
      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="relative isolate overflow-hidden rounded-section bg-gradient-to-br from-hero-from via-hero-via to-hero-to px-6 py-14 text-center text-white shadow-pop sm:px-12 sm:py-16">
          <div className="absolute inset-0 -z-10 bg-dots opacity-40" />
          <div className="absolute -left-16 -top-16 -z-10 size-64 rounded-full bg-primary/40 blur-3xl" />
          <div className="absolute -bottom-20 -right-10 -z-10 size-72 rounded-full bg-cyan/25 blur-3xl" />
          <Rocket className="mx-auto size-8 text-cyan" aria-hidden="true" />
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Ready to launch your next page?</h2>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-white/75">
            Create your free account, invite your team and start building. Upgrade only when you are ready.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              href="/register"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-field bg-white px-6 text-[15px] font-semibold text-[#10172A] transition-colors hover:bg-[#EFECFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Get started free
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-12 items-center justify-center rounded-field border border-white/20 bg-white/5 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              View pricing
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
