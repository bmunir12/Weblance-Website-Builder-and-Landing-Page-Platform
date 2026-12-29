'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Building2, ExternalLink, LayoutDashboard, LogOut, ScrollText, Shield, Users } from 'lucide-react';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/providers';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Logo } from '@/components/ui/logo';
import { apiFetch } from '@/lib/client/api';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/admin/users', label: 'Users', icon: Users, exact: false },
  { href: '/admin/organizations', label: 'Organizations', icon: Building2, exact: false },
  { href: '/admin/audit-logs', label: 'Audit logs', icon: ScrollText, exact: false },
] as const;

export function AdminShell({
  children,
  user,
  hasOrganization,
}: {
  children: ReactNode;
  user: { name: string; email: string; avatarUrl: string | null };
  hasOrganization: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      toast.success('You have been signed out.');
      router.replace('/login');
      router.refresh();
    } catch {
      toast.error('We could not sign you out. Please try again.');
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-field focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Logo href="/admin" />
          <Badge tone="cyan" className="hidden sm:inline-flex">
            <Shield className="size-3" aria-hidden="true" /> Admin console
          </Badge>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href={hasOrganization ? '/dashboard' : '/onboarding'}
              className="hidden items-center gap-1.5 rounded-field px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground sm:inline-flex"
            >
              {hasOrganization ? 'Workspace app' : 'Create organization'}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </Link>
            <ThemeToggle compact />
            <Link
              href="/settings/profile"
              className="inline-flex items-center gap-2 rounded-field border border-border bg-surface p-1 pr-2.5 transition-colors hover:bg-surface-hover"
              aria-label="Your profile"
            >
              <Avatar name={user.name} src={user.avatarUrl} size="sm" className="size-7 text-[11px]" />
              <span className="hidden max-w-[120px] truncate text-sm font-medium text-foreground sm:block">{user.name}</span>
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={signingOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-field border border-border bg-surface px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
              data-testid="admin-signout"
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{signingOut ? 'Signing out…' : 'Sign out'}</span>
            </button>
          </div>
        </div>
        <nav aria-label="Admin sections" className="relative mx-auto flex w-full max-w-7xl items-center gap-1 overflow-x-auto px-4 pb-2 sm:px-6 lg:px-8">
          {NAV.map((item) => {
            const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex shrink-0 items-center gap-2 rounded-field px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-primary-soft text-primary-soft-foreground' : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
                data-testid={`admin-nav-${item.href === '/admin' ? 'overview' : item.href.split('/').pop()}`}
              >
                <item.icon className="size-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </main>
    </div>
  );
}
