import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { safeNextPath } from '@/lib/api-helpers';
import { getOptionalSessionContext } from '@/lib/auth/current';
import { listEnabledOAuthProviders } from '@/lib/services/oauth-service';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to your Weblance account to manage your websites, team and organization.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; email?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next, '');
  const session = await getOptionalSessionContext();
  if (session) redirect(next || '/dashboard');

  const providers = listEnabledOAuthProviders().map((provider) => ({ key: provider.key, name: provider.name }));

  return (
    <LoginForm
      providers={providers}
      next={next}
      oauthError={typeof params.error === 'string' ? params.error : null}
      initialEmail={typeof params.email === 'string' ? params.email : ''}
    />
  );
}
