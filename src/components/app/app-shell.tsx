'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  ClipboardList,
  FlaskConical,
  Globe,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { ContextSwitcher } from '@/components/app/context-switcher';
import { useSession } from '@/components/app/session-provider';
import { ThemeToggle } from '@/components/providers';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Logo } from '@/components/ui/logo';
import { apiFetch } from '@/lib/client/api';
import { ROLE_LABELS } from '@/lib/constants';
import { cn } from '@/lib/utils';

const MAIN_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/team', label: 'Team', icon: Users },
  { href: '/activity', label: 'Activity', icon: Activity },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

/** Modules that are planned but not available yet. Rendered as clearly non-interactive labels. */
const ROADMAP = [
  { label: 'Websites', icon: Globe },
  { label: 'Templates', icon: LayoutTemplate },
  { label: 'Forms & leads', icon: ClipboardList },
  { label: 'A/B testing', icon: FlaskConical },
  { label: 'Analytics', icon: BarChart3 },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === '/settings') return pathname === '/settings' || pathname.startsWith('/settings/');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { context } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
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

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <div onClick={onNavigate}>
          <Logo href="/dashboard" />
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-4 scrollbar-thin">
        <ContextSwitcher onNavigate={onNavigate} />

        <nav aria-label="Primary" className="space-y-1">
          {MAIN_NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 rounded-field px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary-soft text-primary-soft-foreground'
                    : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
                data-testid={`nav-${item.href.slice(1)}`}
              >
                <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
                <span className="flex-1">{item.label}</span>
                {item.href === '/notifications' && context.unreadNotifications > 0 ? (
                  <span
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-bold leading-none text-primary-foreground"
                    aria-label={`${context.unreadNotifications} unread notifications`}
                  >
                    {context.unreadNotifications > 99 ? '99+' : context.unreadNotifications}
                  </span>
                ) : null}
              </Link>
            );
          })}
          {context.user.isPlatformAdmin ? (
            <Link
              href="/admin"
              onClick={onNavigate}
              className="flex items-center gap-2.5 rounded-field px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              data-testid="nav-admin"
            >
              <Shield className="size-[18px] shrink-0" aria-hidden="true" />
              <span className="flex-1">Admin console</span>
              <Badge tone="cyan">Platform</Badge>
            </Link>
          ) : null}
        </nav>

        <div>
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle-foreground">
            Coming in later phases
          </p>
          <ul className="space-y-0.5" aria-label="Planned modules (not yet available)">
            {ROADMAP.map((item) => (
              <li
                key={item.label}
                title="Planned for a later phase — not available yet"
                className="flex cursor-default items-center gap-2.5 rounded-field px-3 py-2 text-sm font-medium text-subtle-foreground"
              >
                <item.icon className="size-[18px] shrink-0 opacity-70" aria-hidden="true" />
                <span className="flex-1">{item.label}</span>
                <span className="rounded-control bg-surface-hover px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-subtle-foreground">
                  Soon
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <div className="flex items-center gap-2.5 rounded-card bg-background px-2.5 py-2">
          <Avatar name={context.user.name} src={context.user.avatarUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{context.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{context.user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={signingOut}
          className="mt-1.5 flex w-full items-center gap-2.5 rounded-field px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
          data-testid="sidebar-signout"
        >
          <LogOut className="size-4" aria-hidden="true" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-field focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[272px] border-r border-border bg-surface lg:block">
        {sidebar()}
      </aside>

      {/* Mobile drawer */}
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="inset-y-0 left-0 right-auto top-0 h-dvh max-h-none w-[86vw] max-w-[300px] translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none rounded-r-modal border-y-0 border-l-0 bg-surface p-0 data-[state=open]:animate-slide-in-left [&>button]:hidden">
          <DialogTitle className="sr-only">Navigation menu</DialogTitle>
          {sidebar(() => setMobileOpen(false))}
        </DialogContent>
      </Dialog>

      <div className="flex min-h-dvh min-w-0 flex-col lg:pl-[272px]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-foreground transition-colors hover:bg-surface-hover lg:hidden"
            aria-label="Open navigation menu"
            data-testid="mobile-menu-button"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">
              {context.activeOrganization?.name ?? 'Weblance'}
              {context.workspaceRole ? (
                <span className="ml-2 hidden text-xs font-medium text-muted-foreground sm:inline">
                  {ROLE_LABELS[context.role ?? 'VIEWER']} · {context.activeWorkspace?.name ?? 'No workspace'}
                </span>
              ) : null}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/notifications"
              className="relative inline-flex size-9 items-center justify-center rounded-field border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              aria-label={`Notifications${context.unreadNotifications > 0 ? ` (${context.unreadNotifications} unread)` : ''}`}
              data-testid="header-notifications"
            >
              <Bell className="size-4" aria-hidden="true" />
              {context.unreadNotifications > 0 ? (
                <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold leading-none text-primary-foreground">
                  {context.unreadNotifications > 9 ? '9+' : context.unreadNotifications}
                </span>
              ) : null}
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-field border border-border bg-surface p-1 pr-2 text-left transition-colors hover:bg-surface-hover sm:pr-2.5"
                  aria-label={`Account menu for ${context.user.name}`}
                  data-testid="user-menu"
                >
                  <Avatar name={context.user.name} src={context.user.avatarUrl} size="sm" className="size-7 text-[11px]" />
                  <span className="hidden max-w-[120px] truncate text-sm font-medium text-foreground sm:block">
                    {context.user.name.split(' ')[0]}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[240px]">
                <DropdownMenuLabel>
                  <span className="block truncate text-sm font-semibold normal-case tracking-normal text-foreground">
                    {context.user.name}
                  </span>
                  <span className="block truncate text-xs font-normal normal-case tracking-normal text-muted-foreground">
                    {context.user.email}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings/profile">
                    <Users aria-hidden="true" />
                    Profile &amp; preferences
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings/security">
                    <Shield aria-hidden="true" />
                    Security
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings/organization">
                    <Settings aria-hidden="true" />
                    Organization settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive disabled={signingOut} onSelect={() => void signOut()} data-testid="user-menu-signout">
                  <LogOut aria-hidden="true" />
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
