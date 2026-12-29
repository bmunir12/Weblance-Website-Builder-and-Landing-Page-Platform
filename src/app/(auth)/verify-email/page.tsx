import type { Metadata } from 'next';
import { VerifyEmailClient } from '@/components/auth/verify-email-client';
import { safeNextPath } from '@/lib/api-helpers';

export const metadata: Metadata = {
  title: 'Verify your email',
  description: 'Confirm your email address to activate your Weblance account.',
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; email?: string; next?: string }>;
}) {
  const params = await searchParams;
  return (
    <VerifyEmailClient
      token={typeof params.token === 'string' ? params.token : ''}
      initialEmail={typeof params.email === 'string' ? params.email : ''}
      next={safeNextPath(params.next, '')}
    />
  );
}
