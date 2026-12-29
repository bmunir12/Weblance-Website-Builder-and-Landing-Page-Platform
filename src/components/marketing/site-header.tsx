'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, Menu } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { ThemeToggle } from '@/components/providers';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/about', label: 'About' },
  { href: '/faq', label: 'FAQ' },
];

export function SiteHeader({ signedIn, dashboardHref = '/dashboard' }: { signedIn: boolean; dashboardHref?: string }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-field px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-primary-soft text-primary-soft-foreground' : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <ThemeToggle compact />
          </div>
          {signedIn ? (
            <Link href={dashboardHref} className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}>
              Go to dashboard
              <ArrowRight aria-hidden="true" />
            </Link>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden sm:inline-flex')}>
                Sign in
              </Link>
              <Link href="/register" className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}>
                Get started
              </Link>
            </>
          )}

          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                className="inline-flex size-10 items-center justify-center rounded-field border border-border bg-surface text-foreground md:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>
            </DialogTrigger>
            <DialogContent className="inset-y-0 left-auto right-0 top-0 h-dvh max-h-none w-[86vw] max-w-sm translate-x-0 translate-y-0 content-start gap-5 rounded-none rounded-l-modal border-y-0 border-r-0 data-[state=open]:animate-slide-in-right">
              <DialogTitle className="text-lg">Menu</DialogTitle>
              <nav aria-label="Mobile" className="flex flex-col gap-1">
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className="rounded-field px-3 py-2.5 text-[15px] font-medium text-foreground hover:bg-surface-hover"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
                {signedIn ? (
                  <Link href={dashboardHref} onClick={() => setMobileOpen(false)} className={buttonVariants({ size: 'md' })}>
                    Go to dashboard
                  </Link>
                ) : (
                  <>
                    <Link href="/register" onClick={() => setMobileOpen(false)} className={buttonVariants({ size: 'md' })}>
                      Get started free
                    </Link>
                    <Link href="/login" onClick={() => setMobileOpen(false)} className={buttonVariants({ variant: 'secondary', size: 'md' })}>
                      Sign in
                    </Link>
                  </>
                )}
                <div className="pt-1">
                  <ThemeToggle />
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
