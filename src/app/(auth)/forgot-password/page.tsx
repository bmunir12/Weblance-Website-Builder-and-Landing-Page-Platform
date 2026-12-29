import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { getOptionalSessionContext } from '@/lib/auth/current';

export const metadata: Metadata = {
  title: 'Forgot password',
  description: 'Request a secure password reset link for your Weblance account.',
};

export default async function ForgotPasswordPage() {
  // Validate the session server-side; the middleware must not redirect on cookie presence alone.
  const session = await getOptionalSessionContext();
  if (session) redirect('/dashboard');
  return <ForgotPasswordForm />;
}
