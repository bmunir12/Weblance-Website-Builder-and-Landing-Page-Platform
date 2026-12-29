import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  Check,
  ClipboardList,
  FlaskConical,
  Globe,
  LayoutTemplate,
  MousePointerClick,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Features',
  description:
    'Explore Weblance features: visual website builder, AI generation, templates, A/B testing, forms and lead management, team roles and enterprise-grade security.',
};

const FEATURE_BLOCKS = [
  {
    icon: MousePointerClick,
    eyebrow: 'Visual builder',
    title: 'Design on a canvas that feels effortless',
    description:
      'Build pages section by section with a visual editor that stays out of your way. Drag, drop, resize and restyle without writing code.',
    points: [
      'Reusable sections, components and global styles',
      'Responsive editing for desktop, tablet and mobile',
      'Undo history, draft previews and safe publishing',
      'Clean, semantic output that search engines understand',
    ],
  },
  {
    icon: Sparkles,
    eyebrow: 'AI generation',
    title: 'Go from a prompt to a complete page draft',
    description:
      'Tell Weblance about your business, audience and goal. AI drafts the structure, headlines, body copy and imagery suggestions so you start ahead.',
    points: [
      'Whole-page drafts tailored to your industry',
      'On-brand tone, colors and typography from your design tokens',
      'Rewrite individual sections or headlines in one click',
      'Monthly AI credits included on Pro and Agency plans',
    ],
  },
  {
    icon: FlaskConical,
    eyebrow: 'Conversion optimization',
    title: 'A/B test what matters and learn faster',
    description:
      'Create variations of a headline, hero or call to action, split traffic between them and watch real conversion data roll in.',
    points: [
      'Traffic split between page variations',
      'Conversion goals tied to views and form submissions',
      'Statistical confidence guidance before you call a winner',
      'Promote the winning variation to your live page',
    ],
  },
  {
    icon: ClipboardList,
    eyebrow: 'Forms & leads',
    title: 'Capture every lead in one organized inbox',
    description:
      'Add forms and popups to any page, collect submissions and manage leads without bolting on another tool.',
    points: [
      'Drag-and-drop form builder with validation and spam protection',
      'Lead pipeline with statuses, assignees and notes',
      'Email notifications for new submissions',
      'CSV export and integrations with your CRM',
    ],
  },
  {
    icon: BarChart3,
    eyebrow: 'Analytics & SEO',
    title: 'Know what is working on every page',
    description:
      'Privacy-conscious, first-party analytics show visitors, page views, traffic sources, top pages and conversions for each website.',
    points: [
      'Per-website and per-page performance dashboards',
      'Traffic source and top landing page breakdowns',
      'SEO settings for titles, descriptions, Open Graph and sitemaps',
      'Fast, lightweight pages served from a global network',
    ],
  },
  {
    icon: Users,
    eyebrow: 'Teams & clients',
    title: 'Built for collaboration from day one',
    description:
      'Organizations hold your billing and members, workspaces separate brands and clients, and roles define exactly who can do what.',
    points: [
      'Six roles: Owner, Administrator, Editor, Designer, Marketer, Viewer',
      'Invite teammates by email with expiring, single-use links',
      'Ownership transfer and safe member removal',
      'A complete audit log of who changed what and when',
    ],
  },
];

const CAPABILITIES = [
  { icon: LayoutTemplate, title: 'Template library', description: 'Professionally designed starters for landing pages, SaaS, agencies, e-commerce, events and more.' },
  { icon: Workflow, title: 'CMS & blog', description: 'Structured collections and a blog engine for content that stays fresh and ranks.' },
  { icon: Globe, title: 'Custom domains & SSL', description: 'Connect your own domain with guided DNS records and automatic certificate management.' },
  { icon: Search, title: 'Technical SEO', description: 'Editable metadata, canonical URLs, sitemaps, robots controls and clean markup.' },
  { icon: ShieldCheck, title: 'Security & access', description: 'Two-factor authentication, session management, login history and role-based permissions.' },
  { icon: BarChart3, title: 'Real-time usage', description: 'Live plan usage, storage meters and honest limits on every workspace.' },
];

export default function FeaturesPage() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-hero-from via-hero-via to-hero-to text-white">
        <div className="absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="mx-auto w-full max-w-7xl px-4 py-20 text-center sm:px-6 lg:px-8 lg:py-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            <Sparkles className="size-3.5 text-cyan" aria-hidden="true" />
            Platform features
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Everything you need to design, launch and grow websites
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg">
            Weblance combines a visual builder, AI generation, conversion tooling and team collaboration in one
            thoughtfully designed platform.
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
              See pricing
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-20 sm:px-6 lg:px-8">
        {FEATURE_BLOCKS.map((feature, index) => (
          <article
            key={feature.title}
            className="grid gap-8 rounded-section border border-border bg-surface p-6 shadow-card sm:p-8 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-14 lg:p-10"
          >
            <div className={index % 2 === 1 ? 'lg:order-2' : undefined}>
              <span className="flex size-11 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
                <feature.icon className="size-5" aria-hidden="true" />
              </span>
              <p className="mt-4 text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">{feature.eyebrow}</p>
              <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{feature.title}</h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">{feature.description}</p>
            </div>
            <ul className={`grid gap-3 rounded-card border border-border bg-background p-5 sm:grid-cols-2 ${index % 2 === 1 ? 'lg:order-1' : ''}`}>
              {feature.points.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
                  <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-foreground">
                    <Check className="size-2.5" strokeWidth={3.5} aria-hidden="true" />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary">And more</span>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              The details that make the difference
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((capability) => (
              <div key={capability.title} className="rounded-card border border-border bg-background p-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-card bg-surface text-primary shadow-card">
                    <capability.icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="font-display text-[15px] font-bold text-foreground">{capability.title}</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{capability.description}</p>
              </div>
            ))}
          </div>
          <div className="mt-12 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/register" className={buttonVariants({ size: 'lg' })}>
              Create your free account
              <ArrowRight aria-hidden="true" />
            </Link>
            <Link href="/pricing" className={buttonVariants({ variant: 'secondary', size: 'lg' })}>
              Compare plans
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
