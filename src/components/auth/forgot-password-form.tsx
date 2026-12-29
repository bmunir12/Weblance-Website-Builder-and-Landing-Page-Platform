'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { KeyRound, MailCheck } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { forgotPasswordSchema } from '@/lib/validation/auth';

type FormValues = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: resolverFor<FormValues>(forgotPasswordSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await apiFetch('/api/auth/forgot-password', { method: 'POST', body: { email: values.email } });
      setSentTo(values.email);
    } catch (error) {
      if (applyFieldErrors(error, setError)) return;
      if (error instanceof ApiClientError && error.retryAfterSeconds) {
        setFormError(`${error.message} (about ${Math.ceil(error.retryAfterSeconds / 60)} minutes)`);
        return;
      }
      setFormError(errorMessage(error));
    }
  });

  if (sentTo) {
    return (
      <div className="space-y-6" data-testid="forgot-sent">
        <span className="inline-flex size-12 items-center justify-center rounded-card bg-success-soft text-success-foreground">
          <MailCheck className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">Check your email</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            If an account exists for <span className="font-semibold text-foreground">{sentTo}</span>, we sent a link to
            reset your password. The link expires in 1 hour.
          </p>
        </div>
        <FormAlert tone="info">
          Didn&apos;t get the email? Check your spam folder, or{' '}
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="font-semibold underline underline-offset-2 hover:no-underline"
          >
            try a different email address
          </button>
          .
        </FormAlert>
        <p className="text-sm text-muted-foreground">
          <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
            ← Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <span className="inline-flex size-12 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
        <KeyRound className="size-6" aria-hidden="true" />
      </span>
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">Forgot your password?</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Enter the email address you registered with and we&apos;ll send you a secure link to choose a new password.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}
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
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} data-testid="forgot-submit">
          Send reset link
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{' '}
        <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
