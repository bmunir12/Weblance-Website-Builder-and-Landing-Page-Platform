'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Building2, CreditCard, FolderKanban, ShieldCheck, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/settings/profile', label: 'Profile', icon: UserRound },
  { href: '/settings/security', label: 'Security', icon: ShieldCheck },
  { href: '/settings/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings/organization', label: 'Organization', icon: Building2 },
  { href: '/settings/workspaces', label: 'Workspaces', icon: FolderKanban },
  { href: '/settings/billing', label: 'Billing & plan', icon: CreditCard },
] as const;

/** Section navigation for the settings area. */
export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings sections" className="flex flex-wrap gap-1.5" data-testid="settings-nav">
      {ITEMS.map((item) => {
        const active = pathname === item.href || (item.href === '/settings/workspaces' && pathname.startsWith('/settings/workspaces/'));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex items-center gap-2 rounded-field border px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'border-primary/30 bg-primary-soft text-primary-soft-foreground'
                : 'border-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground',
            )}
            data-testid={`settings-nav-${item.href.split('/').pop()}`}
          >
            <item.icon className="size-4 shrink-0" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
