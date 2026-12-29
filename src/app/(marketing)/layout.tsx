import type { ReactNode } from 'react';
import { getOptionalSessionContext } from '@/lib/auth/current';
import { SiteFooter } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const session = await getOptionalSessionContext();
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={Boolean(session)} />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
