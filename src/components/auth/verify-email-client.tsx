'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BadgeCheck, MailCheck, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { apiFetch, errorMessage } from '@/lib/client/api';

type State = 'verifying' | 'success' | 'error';

export function VerifyEmailClient({
  token,
  initialEmail = '',
  next = '',
}: {
  token: string;
  initialEmail?: string;
  /** Validated app-relative destination to continue to after verification (e.g. an invitation). */
  next?: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>(token ? 'verifying' : 'error');
  const [message, setMessage] = useState<string>(
    token ? '' : 'This link is missing its verification token. Enter your email to request a new link.',
  );
  const [email, setEmail] = useState(initialEmail);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const started = useRef(false);

  const verify = useCallback(async () => {
    try {
      const result = await apiFetch<{ verified: boolean; alreadyVerified: boolean; next: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: { token, next: next || undefined },
      });
      setState('success');
      if (result.alreadyVerified) {
        toast.info('Your email was already verified. Taking you to sign in…');
        router.replace('/login');
        router.refresh();
        return;
      }
      toast.success('Email verified — welcome to Weblance!');
      router.replace(result.next || '/onboarding');
      router.refresh();
    } catch (error) {
      setState('error');
      setMessage(errorMessage(error, 'This verification link is invalid or has expired.'));
    }
  }, [router, token, next]);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void verify();
  }, [token, verify]);

  async function resend(event: React.FormEvent) {
    event.preventDefault();
    setResendError(null);
    if (!email.trim()) {
      setResendError('Enter the email address you registered with.');
      return;
    }
    setResending(true);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setResent(true);
      toast.success(result.message);
    } catch (error) {
      setResendError(errorMessage(error));
    } finally {
      setResending(false);
    }
  }

  if (state === 'verifying') {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
          <MailCheck className="size-6" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground">Verifying your email…</h1>
        <Spinner label="Confirming your verification link" />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid={state === 'success' ? 'verify-success' : 'verify-error'}>
      <span
        className={
          state === 'success'
            ? 'inline-flex size-12 items-center justify-center rounded-card bg-success-soft text-success-foreground'
            : 'inline-flex size-12 items-center justify-center rounded-card bg-error-soft text-error-foreground'
        }
      >
        {state === 'success' ? <BadgeCheck className="size-6" aria-hidden="true" /> : <TriangleAlert className="size-6" aria-hidden="true" />}
      </span>

      {state === 'success' ? (
        <>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
              Email verified!
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your account is active. Taking you to your workspace…
            </p>
          </div>
          <Link href="/onboarding" className="inline-flex text-sm font-semibold text-primary underline-offset-4 hover:underline">
            Continue to onboarding →
          </Link>
        </>
      ) : (
        <>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
              We couldn&apos;t verify this link
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground" role="alert">
              {message}
            </p>
          </div>

          <form onSubmit={resend} className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card" noValidate>
            <p className="text-sm font-medium text-foreground">Request a new verification email</p>
            {resent ? (
              <FormAlert tone="success">If an unverified account exists for that email, a new link is on its way.</FormAlert>
            ) : null}
            {resendError ? <FormAlert>{resendError}</FormAlert> : null}
            <Field label="Email address" htmlFor="verify-email">
              <Input
                id="verify-email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Button type="submit" className="w-full" loading={resending}>
              Send new verification link
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground">
            Remembered your password?{' '}
            <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
              Back to sign in
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
