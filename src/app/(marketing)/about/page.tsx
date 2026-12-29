import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Building2, Check, Compass, HeartHandshake, Layers, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { APP_NAME, APP_TAGLINE } from '@/lib/constants';

export const metadata: Metadata = {
  title: 'About',
  description:
    'Why Weblance exists: a website builder and landing page platform that gives founders, marketers, freelancers and agencies speed without sacrificing control.',
};

const VALUES = [
  {
    icon: Compass,
    title: 'Clarity over complexity',
    description:
      'Powerful tools should feel obvious. Every screen, label and default is designed so you always know what will happen next.',
  },
  {
    icon: ShieldCheck,
    title: 'Trust is a feature',
    description:
      'Real security controls — two-factor authentication, session revoke, role-based permissions and audit logs — are part of the foundation, not an upsell.',
  },
  {
    icon: HeartHandshake,
    title: 'Honest by default',
    description:
      'No invented metrics, no fake activity, no dark patterns. If a number is shown, it comes from real data you can trace.',
  },
  {
    icon: Layers,
    title: 'Built to grow with you',
    description:
      'Start with one landing page on the Free plan and grow into multiple workspaces, client brands and teams without migrating platforms.',
  },
];

const AUDIENCES = [
  {
    icon: Sparkles,
    title: 'Founders',
    description: 'Validate an idea this afternoon. Launch a clear, credible landing page and start collecting leads the same day.',
  },
  {
    icon: Building2,
    title: 'Marketing teams',
    description: 'Ship campaign pages without a developer queue, run A/B tests and see which message converts.',
  },
  {
    icon: Users,
    title: 'Freelancers & agencies',
    description: 'Keep every client in its own workspace with the right access, a complete audit trail and clean handover.',
  },
];

export default function AboutPage() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-hero-from via-hero-via to-hero-to text-white">
        <div className="absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="mx-auto w-full max-w-7xl px-4 py-20 text-center sm:px-6 lg:px-8 lg:py-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            <Sparkles className="size-3.5 text-cyan" aria-hidden="true" />
            About {APP_NAME}
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            {APP_TAGLINE}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg">
            Weblance is a website builder and landing page platform for people who need to launch fast and still care about
            craft, control and conversion.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-field bg-white px-5 text-[15px] font-semibold text-[#10172A] transition-colors hover:bg-[#EFECFF]"
            >
              Start free
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-11 items-center justify-center rounded-field border border-white/20 bg-white/5 px-5 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              See plans
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16">
          <div>
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Our mission</span>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              Great websites shouldn&apos;t require a launch team
            </h2>
            <div className="mt-5 space-y-4 text-base leading-relaxed text-muted-foreground">
              <p>
                Too many good ideas never make it online because the tools are either too limited or too complicated. A
                landing page should take an afternoon, not a sprint. A campaign page should not wait in a developer queue.
              </p>
              <p>
                Weblance brings the whole workflow into one platform: a visual builder that produces clean markup, AI that
                drafts complete pages from a short brief, templates designed by professionals, native forms and lead
                management, A/B testing and first-party analytics.
              </p>
              <p>
                And because real teams share the work, every organization gets workspaces, six granular roles, expiring
                invitations, ownership transfer and an audit log of every meaningful change.
              </p>
            </div>
          </div>
          <div className="rounded-section border border-border bg-surface p-6 shadow-card sm:p-8">
            <h3 className="font-display text-lg font-bold text-foreground">What guides us</h3>
            <ul className="mt-4 space-y-3.5">
              {[
                'Ship websites you are proud to put your name on',
                'Make the secure choice the easy choice',
                'Show real data — never inflate or invent it',
                'Respect the people who visit your pages with fast, accessible experiences',
                'Price fairly with a genuinely useful free plan',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-foreground">
                    <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Values</span>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              Principles behind the product
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {VALUES.map((value) => (
              <div key={value.title} className="rounded-card border border-border bg-background p-6">
                <span className="flex size-10 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
                  <value.icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-display text-lg font-bold text-foreground">{value.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{value.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">Who it&apos;s for</span>
          <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Built for people who ship
          </h2>
        </div>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {AUDIENCES.map((audience) => (
            <div key={audience.title} className="rounded-card border border-border bg-surface p-6 shadow-card">
              <span className="flex size-10 items-center justify-center rounded-card bg-cyan-soft text-cyan-foreground">
                <audience.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-foreground">{audience.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{audience.description}</p>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-col items-center justify-center gap-3 rounded-section border border-primary/25 bg-primary-soft/60 p-8 text-center sm:flex-row sm:text-left">
          <div className="flex-1">
            <h2 className="font-display text-xl font-extrabold text-foreground">Ready to see it for yourself?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Create a free account, set up your workspace and invite your team in under a minute.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link href="/register" className={buttonVariants({ size: 'lg' })}>
              Create free account
              <ArrowRight aria-hidden="true" />
            </Link>
            <Link href="/faq" className={buttonVariants({ variant: 'secondary', size: 'lg' })}>
              Read the FAQ
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
