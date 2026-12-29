import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/app/admin-shell';
import { AdminSessionProvider } from '@/components/app/admin-session-provider';
import { requireSessionContext } from '@/lib/auth/current';

export const metadata: Metadata = {
  title: { default: 'Admin console', template: '%s · Weblance Admin' },
  description: 'Platform administration for Weblance: users, organizations, audit logs and operational metrics.',
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireSessionContext('/admin');
  if (!session.user.isPlatformAdmin) notFound();

  return (
    <AdminSessionProvider userId={session.user.id}>
      <AdminShell user={session.user} hasOrganization={session.organizations.length > 0}>
        {children}
      </AdminShell>
    </AdminSessionProvider>
  );
}
