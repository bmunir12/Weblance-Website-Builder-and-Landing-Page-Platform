'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { z } from 'zod';
import { PasswordInput, PasswordRequirements } from '@/components/auth/password-input';
import { Button } from '@/components/ui/button';
import { Field, FormAlert } from '@/components/ui/field';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { resetPasswordSchema } from '@/lib/validation/auth';

const formSchema = z
  .object({
    password: resetPasswordSchema.shape.password,
    confirmPassword: z.string().min(1, 'Confirm your new password.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });
type FormValues = z.infer<typeof formSchema>;

export function ResetPasswordForm({ token }: { token: string }) {
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenInvalid, setTokenInvalid] = useState(!token);
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: resolverFor<FormValues>(formSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const password = watch('password');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await apiFetch<{ email: string; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { token, password: values.password },
      });
      setDoneEmail(result.email);
    } catch (error) {
      if (applyFieldErrors(error, setError)) return;
      if (error instanceof ApiClientError && error.code === 'INVALID_TOKEN') {
        setTokenInvalid(true);
        setFormError(error.message);
        return;
      }
      setFormError(errorMessage(error));
    }
  });

  if (doneEmail) {
    return (
      <div className="space-y-6" data-testid="reset-success">
        <span className="inline-flex size-12 items-center justify-center rounded-card bg-success-soft text-success-foreground">
          <CheckCircle2 className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">Password updated</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Your password was changed and every existing session was signed out for your security. Sign in with your
            new password to continue.
          </p>
        </div>
        <Link
          href={`/login?email=${encodeURIComponent(doneEmail)}`}
          className="inline-flex h-11 w-full items-center justify-center rounded-field bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          data-testid="reset-continue"
        >
          Continue to sign in
        </Link>
      </div>
    );
  }

  if (tokenInvalid) {
    return (
      <div className="space-y-6" data-testid="reset-invalid">
        <span className="inline-flex size-12 items-center justify-center rounded-card bg-error-soft text-error-foreground">
          <ShieldAlert className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
            This reset link isn&apos;t valid
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {formError ?? 'Password reset links expire after 1 hour and can only be used once.'}
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <Link
            href="/forgot-password"
            className="inline-flex h-11 items-center justify-center rounded-field bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Request a new reset link
          </Link>
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-field border border-border bg-surface px-5 text-[15px] font-medium text-foreground transition-colors hover:bg-surface-hover"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">Choose a new password</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Pick a strong password you don&apos;t use anywhere else. You&apos;ll be signed out of all devices.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <Field label="New password" htmlFor="password" required error={errors.password?.message}>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            aria-invalid={errors.password ? true : undefined}
            {...register('password')}
          />
        </Field>
        <PasswordRequirements value={password ?? ''} />
        <Field label="Confirm new password" htmlFor="confirmPassword" required error={errors.confirmPassword?.message}>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            placeholder="Type your new password again"
            aria-invalid={errors.confirmPassword ? true : undefined}
            {...register('confirmPassword')}
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} data-testid="reset-submit">
          Update password
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
          ← Back to sign in
        </Link>
      </p>
    </div>
  );
}
