import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { OnboardingForm } from '@/components/onboarding/onboarding-form';
import { requireSessionContext } from '@/lib/auth/current';

export const metadata: Metadata = {
  title: 'Set up your workspace',
  description: 'Create your organization and first workspace on Weblance.',
};

export default async function OnboardingPage() {
  const session = await requireSessionContext('/onboarding');
  if (session.activeOrganizationId && session.activeOrganization) {
    redirect('/dashboard');
  }
  return <OnboardingForm userName={session.user.name} userEmail={session.user.email} />;
}
