import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MessageCircleQuestion, Sparkles } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'FAQ',
  description:
    'Answers to common questions about Weblance accounts, plans, security, teams, billing and the website builder.',
};

const GROUPS: Array<{
  title: string;
  items: Array<{ question: string; answer: string }>;
}> = [
  {
    title: 'Getting started',
    items: [
      {
        question: 'What is Weblance?',
        answer:
          'Weblance is an all-in-one website builder and landing page platform. It combines a visual editor, AI-assisted page drafting, professionally designed templates, native forms and lead management, A/B testing, first-party analytics, custom domains and team collaboration in one product.',
      },
      {
        question: 'Do I need a credit card to start?',
        answer:
          'No. Creating an account and using the Free plan does not require a credit card. The Free plan includes 2 websites with up to 5 pages each, a Weblance subdomain and 100 MB of storage.',
      },
      {
        question: 'Can I try paid features before paying?',
        answer:
          'Paid plans include a 14-day trial when you subscribe. Online checkout is not enabled in this build of Weblance yet — the plan catalogue and real usage counters are visible in your organization settings so you can see exactly what each plan includes.',
      },
    ],
  },
  {
    title: 'Accounts & security',
    items: [
      {
        question: 'How do you protect my account?',
        answer:
          'Passwords are hashed with bcrypt and never stored in plain text. We support two-factor authentication with an authenticator app and single-use recovery codes, show your active sessions so you can revoke any device, keep a login history including failed attempts, and lock accounts temporarily after repeated failed sign-ins.',
      },
      {
        question: 'Can I sign in with Google or Microsoft?',
        answer:
          'Yes, when those providers are configured for the deployment you are using. If a provider is not configured it is hidden from the login page rather than shown as a broken button.',
      },
      {
        question: 'How do I delete my account?',
        answer:
          'Open Settings → Security and use the account deletion section. You will be asked to confirm your password. If you are the sole owner of an organization you can delete it at the same time; if other members rely on an organization you own, transfer ownership first.',
      },
    ],
  },
  {
    title: 'Teams, workspaces & roles',
    items: [
      {
        question: 'What is the difference between an organization and a workspace?',
        answer:
          'An organization holds your team, billing and plan limits. Workspaces live inside an organization and keep brands, clients or campaigns separate — each has its own members, roles and websites.',
      },
      {
        question: 'Which roles are available?',
        answer:
          'There are six organization roles: Owner, Administrator, Editor, Designer, Marketer and Viewer. Each maps to a precise permission set that is enforced on the server for every request. Only the Owner can invite administrators, delete the organization or transfer ownership.',
      },
      {
        question: 'How do invitations work?',
        answer:
          'Owners and administrators invite people by email. Each invitation is a single-use, expiring link valid for 7 days. The invited person must sign in with the same email address to accept, and they can choose to be added to a specific workspace at the same time.',
      },
    ],
  },
  {
    title: 'Billing & plans',
    items: [
      {
        question: 'How do plan limits work?',
        answer:
          'Every organization has a plan with limits on workspaces, members, websites, pages, storage, forms, leads, experiments and AI credits. Usage counters are computed live from your data and shown on the Billing & plan page. When you reach a limit, the server refuses the extra resource with a clear message instead of silently allowing it.',
      },
      {
        question: 'What happens if I downgrade?',
        answer:
          'Your existing content is never deleted by a plan change. New resources above the lower plan limit are blocked until usage falls back within the limit, or you upgrade again.',
      },
      {
        question: 'Is billing available in this build?',
        answer:
          'Paid plans are shown with their real limits and prices, but online checkout and payment processing are not enabled yet. No charges are made and no payment methods are collected.',
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-hero-from via-hero-via to-hero-to text-white">
        <div className="absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="mx-auto w-full max-w-7xl px-4 py-20 text-center sm:px-6 lg:px-8 lg:py-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            <Sparkles className="size-3.5 text-cyan" aria-hidden="true" />
            Frequently asked questions
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Everything you might be wondering
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg">
            Straight answers about accounts, security, teams, plans and how Weblance works.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-4xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="space-y-12">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-foreground">{group.title}</h2>
              <div className="mt-5 space-y-3">
                {group.items.map((item) => (
                  <details
                    key={item.question}
                    className="group rounded-card border border-border bg-surface px-5 py-4 shadow-card open:border-primary/30"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left font-display text-[15px] font-bold text-foreground [&::-webkit-details-marker]:hidden">
                      {item.question}
                      <span
                        aria-hidden="true"
                        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-hover text-lg leading-none text-muted-foreground transition-transform group-open:rotate-45 group-open:bg-primary-soft group-open:text-primary-soft-foreground"
                      >
                        +
                      </span>
                    </summary>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-col items-center gap-4 rounded-section border border-border bg-surface p-8 text-center shadow-card">
          <span className="flex size-11 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
            <MessageCircleQuestion className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-xl font-extrabold text-foreground">Still have a question?</h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
              Our team is happy to help with anything about accounts, plans or building your first site.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <a href="mailto:support@weblance.io" className={buttonVariants({ variant: 'secondary' })}>
              Email support
            </a>
            <Link href="/register" className={buttonVariants()}>
              Create free account
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
