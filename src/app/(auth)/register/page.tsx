import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/auth/register-form';
import { safeNextPath } from '@/lib/api-helpers';
import { getOptionalSessionContext } from '@/lib/auth/current';
import { listEnabledOAuthProviders } from '@/lib/services/oauth-service';

export const metadata: Metadata = {
  title: 'Create your account',
  description:
    'Create a free Weblance account and start building landing pages and websites with AI, templates and built-in A/B testing.',
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = safeNextPath(params.next, '');
  const session = await getOptionalSessionContext();
  if (session) redirect(next || '/dashboard');

  const providers = listEnabledOAuthProviders().map((provider) => ({ key: provider.key, name: provider.name }));
  return <RegisterForm providers={providers} next={next} />;
}
