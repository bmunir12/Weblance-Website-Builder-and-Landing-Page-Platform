import type { ReactNode } from 'react';
import { AppShell } from '@/components/app/app-shell';
import { SessionProvider } from '@/components/app/session-provider';
import { requireOrgContext } from '@/lib/auth/current';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const context = await requireOrgContext();
  return (
    <SessionProvider context={context}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
