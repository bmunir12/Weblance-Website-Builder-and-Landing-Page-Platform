'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { OAuthButtons, type OAuthProviderOption } from '@/components/auth/oauth-buttons';
import { PasswordInput } from '@/components/auth/password-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { loginSchema } from '@/lib/validation/auth';

const formSchema = loginSchema.extend({
  remember: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_failed: 'We could not complete sign-in with that provider. Please try again.',
  oauth_state_invalid: 'Your sign-in attempt expired or could not be verified. Please try again.',
  oauth_denied: 'Sign-in with the provider was cancelled.',
  oauth_not_configured: 'That sign-in provider is not configured on this server.',
  oauth_email: 'The provider did not share a verified email address, so we could not sign you in.',
  account_suspended: 'This account has been suspended. Please contact support.',
};

export function LoginForm({
  providers,
  next,
  oauthError,
  initialEmail = '',
}: {
  providers: OAuthProviderOption[];
  next: string;
  oauthError: string | null;
  initialEmail?: string;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(oauthError ? (OAUTH_ERROR_MESSAGES[oauthError] ?? OAUTH_ERROR_MESSAGES.oauth_failed) : null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: resolverFor<FormValues>(formSchema),
    defaultValues: { email: initialEmail, password: '', remember: false },
  });

  const destination = next || '/dashboard';

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setNeedsVerification(false);
    setResent(false);
    try {
      const result = await apiFetch<{ twoFactorRequired: boolean; challengeToken?: string }>('/api/auth/login', {
        method: 'POST',
        body: { email: values.email, password: values.password, remember: values.remember },
      });
      if (result.twoFactorRequired && result.challengeToken) {
        setRemember(values.remember);
        setChallengeToken(result.challengeToken);
        setCode('');
        setTwoFactorError(null);
        return;
      }
      toast.success('Welcome back!');
      router.replace(destination);
      router.refresh();
    } catch (error) {
      if (applyFieldErrors(error, setError)) {
        setFormError('Please check the highlighted fields.');
        return;
      }
      if (error instanceof ApiClientError && error.code === 'EMAIL_NOT_VERIFIED') {
        setFormError(error.message);
        setNeedsVerification(true);
        return;
      }
      setFormError(errorMessage(error, 'We could not sign you in. Please try again.'));
    }
  });

  async function resendVerification() {
    const email = getValues('email');
    if (!email) {
      setFormError('Enter your email address above, then request a new verification link.');
      return;
    }
    setResending(true);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
        body: { email },
      });
      setResent(true);
      setNeedsVerification(false);
      toast.success(result.message);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setResending(false);
    }
  }

  async function verifyTwoFactor(event: React.FormEvent) {
    event.preventDefault();
    if (!challengeToken) return;
    if (code.trim().length < 6) {
      setTwoFactorError('Enter the 6-digit code from your authenticator app or one of your recovery codes.');
      return;
    }
    setVerifying(true);
    setTwoFactorError(null);
    try {
      await apiFetch('/api/auth/2fa/verify', {
        method: 'POST',
        body: { challengeToken, code: code.trim(), remember },
      });
      toast.success('Welcome back!');
      router.replace(destination);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'INVALID_TOKEN') {
        setChallengeToken(null);
        setTwoFactorError(null);
        setFormError(error.message);
      } else {
        setTwoFactorError(errorMessage(error, 'That code was not accepted. Please try again.'));
      }
    } finally {
      setVerifying(false);
    }
  }

  if (challengeToken) {
    return (
      <div className="space-y-6" data-testid="two-factor-step">
        <div className="space-y-2 text-center sm:text-left">
          <span className="inline-flex size-11 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </span>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
            Two-factor verification
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Enter the 6-digit code from your authenticator app. Lost your device? Enter one of your saved recovery codes
            instead.
          </p>
        </div>

        <form onSubmit={verifyTwoFactor} className="space-y-4" noValidate>
          {twoFactorError ? <FormAlert>{twoFactorError}</FormAlert> : null}
          <Field label="Authentication code" htmlFor="twofa-code">
            <Input
              id="twofa-code"
              name="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              inputMode="text"
              autoCapitalize="characters"
              placeholder="123456 or XXXX-XXXX"
              className="h-11 text-center font-mono text-base tracking-[0.2em]"
              maxLength={12}
              autoFocus
              aria-invalid={twoFactorError ? true : undefined}
            />
          </Field>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
            <Checkbox checked={remember} onCheckedChange={(checked) => setRemember(checked === true)} />
            Keep me signed in on this device for 30 days
          </label>

          <Button type="submit" size="lg" className="w-full" loading={verifying} data-testid="twofa-submit">
            Verify and sign in
          </Button>
          <button
            type="button"
            onClick={() => {
              setChallengeToken(null);
              setTwoFactorError(null);
              setCode('');
            }}
            className="mx-auto flex items-center gap-1.5 rounded-field px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Use a different account
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">Welcome back</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Sign in to your Weblance account to manage your websites and team.
        </p>
      </div>

      <OAuthButtons providers={providers} next={next || undefined} />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError ? (
          <FormAlert>
            <p>{formError}</p>
            {needsVerification ? (
              <button
                type="button"
                onClick={() => void resendVerification()}
                disabled={resending}
                className="mt-1.5 font-semibold underline underline-offset-2 hover:no-underline disabled:opacity-60"
                data-testid="resend-verification"
              >
                {resending ? 'Sending…' : 'Send a new verification email'}
              </button>
            ) : null}
          </FormAlert>
        ) : null}
        {resent ? (
          <FormAlert tone="success">
            Check your inbox — we sent a new verification link. It expires in 24 hours.
          </FormAlert>
        ) : null}

        <Field label="Email address" htmlFor="email" required error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={errors.email ? true : undefined}
            {...register('email')}
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          required
          error={errors.password?.message}
          labelAction={
            <Link href="/forgot-password" className="rounded-control text-[13px] font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          }
        >
          {/* PasswordInput forwards the Field-injected id/aria props to the real <input>. */}
          <PasswordInput
            id="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            aria-invalid={errors.password ? true : undefined}
            {...register('password')}
          />
        </Field>

        <Controller
          control={control}
          name="remember"
          render={({ field }) => (
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
              <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
              Keep me signed in on this device for 30 days
            </label>
          )}
        />

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} data-testid="login-submit">
          Sign in
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        New to Weblance?{' '}
        <Link
          href={next ? `/register?next=${encodeURIComponent(next)}` : '/register'}
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          Create a free account
        </Link>
      </p>
    </div>
  );
}
