import Link from 'next/link';
import type { ReactNode } from 'react';
import { Check, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { APP_TAGLINE } from '@/lib/constants';

const POINTS = [
  'Visual website builder with AI page drafts',
  'A/B testing, forms and lead management built in',
  'Organizations, workspaces and six granular team roles',
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="relative isolate hidden w-[44%] max-w-[600px] flex-col justify-between overflow-hidden bg-gradient-to-br from-hero-from via-hero-via to-hero-to p-10 text-white lg:flex xl:p-14">
        <div className="absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_95%)]" />
        <div className="absolute -left-24 top-24 -z-10 size-80 rounded-full bg-primary/40 blur-3xl" />
        <div className="absolute -bottom-24 -right-16 -z-10 size-80 rounded-full bg-cyan/25 blur-3xl" />

        <Link href="/" className="inline-flex items-center gap-2.5 self-start rounded-field" aria-label="Weblance home">
          <span className="flex size-9 items-center justify-center rounded-card bg-white/10 ring-1 ring-white/20 backdrop-blur">
            <svg width="20" height="20" viewBox="0 0 64 64" aria-hidden="true">
              <path
                d="M12 20l9 28 11-19 11 19 9-28"
                fill="none"
                stroke="#fff"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="52" cy="14" r="5" fill="#22D3EE" />
            </svg>
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight">Weblance</span>
        </Link>

        <div className="max-w-md">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            <Sparkles className="size-3.5 text-cyan" aria-hidden="true" />
            {APP_TAGLINE}
          </span>
          <h2 className="mt-5 font-display text-4xl font-extrabold leading-[1.1] tracking-tight">
            Design, launch and grow websites{' '}
            <span className="bg-gradient-to-r from-[#C4B5FD] to-[#67E8F9] bg-clip-text text-transparent">
              without limits.
            </span>
          </h2>
          <ul className="mt-8 space-y-3.5">
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[15px] leading-snug text-white/80">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#6EE7B7]">
                  <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2.5 text-[13px] text-white/60">
          <ShieldCheck className="size-4 text-[#6EE7B7]" aria-hidden="true" />
          Protected with optional two-factor authentication and active session control.
        </div>
      </aside>

      <main id="main-content" className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="lg:hidden">
            <Logo />
          </div>
          <Link
            href="/"
            className="ml-auto rounded-field px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            ← Back to home
          </Link>
        </div>
        <div className="flex flex-1 items-start justify-center px-4 pb-14 pt-2 sm:items-center sm:px-8 sm:pt-0">
          <div className="w-full max-w-[430px]">{children}</div>
        </div>
      </main>
    </div>
  );
}
