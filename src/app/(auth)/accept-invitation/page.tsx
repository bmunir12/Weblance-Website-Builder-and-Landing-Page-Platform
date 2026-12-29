import type { Metadata } from 'next';
import { AcceptInvitationClient } from '@/components/auth/accept-invitation-client';
import { getOptionalSessionContext } from '@/lib/auth/current';

export const metadata: Metadata = {
  title: 'Accept invitation',
  description: 'Accept your invitation to join a team on Weblance.',
};

export default async function AcceptInvitationPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const params = await searchParams;
  const session = await getOptionalSessionContext();
  return (
    <AcceptInvitationClient
      token={typeof params.token === 'string' ? params.token : ''}
      signedInEmail={session?.user.email ?? null}
      signedInName={session?.user.name ?? null}
    />
  );
}
