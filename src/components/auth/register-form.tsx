'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { OAuthButtons, type OAuthProviderOption } from '@/components/auth/oauth-buttons';
import { PasswordInput, PasswordRequirements } from '@/components/auth/password-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { registerSchema } from '@/lib/validation/auth';

const formSchema = registerSchema.omit({ next: true });
type FormValues = z.infer<typeof formSchema>;

export function RegisterForm({ providers, next = '' }: { providers: OAuthProviderOption[]; next?: string }) {
  const [formError, setFormError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: resolverFor<FormValues>(formSchema),
    defaultValues: { name: '', email: '', password: '', acceptTerms: false },
  });

  const password = watch('password');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await apiFetch<{ email: string; message: string }>('/api/auth/register', {
        method: 'POST',
        body: {
          name: values.name,
          email: values.email,
          password: values.password,
          acceptTerms: values.acceptTerms,
          next: next || undefined,
        },
      });
      setRegisteredEmail(result.email);
    } catch (error) {
      if (applyFieldErrors(error, setError)) {
        setFormError('Please check the highlighted fields.');
        return;
      }
      setFormError(errorMessage(error, 'We could not create your account. Please try again.'));
    }
  });

  async function resend() {
    if (!registeredEmail) return;
    setResending(true);
    try {
      const result = await apiFetch<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
        body: { email: registeredEmail },
      });
      toast.success(result.message);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setResending(false);
    }
  }

  if (registeredEmail) {
    return (
      <div className="space-y-6" data-testid="register-success">
        <span className="inline-flex size-12 items-center justify-center rounded-card bg-success-soft text-success-foreground">
          <MailCheck className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
            Check your inbox
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            We sent a verification link to <span className="font-semibold text-foreground">{registeredEmail}</span>. Click
            the link in that email to activate your account. The link expires in 24 hours.
          </p>
        </div>
        <FormAlert tone="info">
          Can&apos;t find it? Check your spam folder, or{' '}
          <button
            type="button"
            onClick={() => void resend()}
            disabled={resending}
            className="font-semibold underline underline-offset-2 hover:no-underline disabled:opacity-60"
            data-testid="resend-verification"
          >
            {resending ? 'sending…' : 'send a new verification email'}
          </button>
          .
        </FormAlert>
        <p className="text-sm text-muted-foreground">
          Already verified?{' '}
          <Link
            href={`/login?email=${encodeURIComponent(registeredEmail)}${next ? `&next=${encodeURIComponent(next)}` : ''}`}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
          Create your Weblance account
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Start free — no credit card required. Set up your workspace in under a minute.
        </p>
      </div>

      <OAuthButtons providers={providers} mode="signup" next={next || undefined} />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <Field label="Full name" htmlFor="name" required error={errors.name?.message}>
          <Input
            id="name"
            autoComplete="name"
            placeholder="Alex Morgan"
            aria-invalid={errors.name ? true : undefined}
            {...register('name')}
          />
        </Field>

        <Field label="Work email" htmlFor="email" required error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={errors.email ? true : undefined}
            {...register('email')}
          />
        </Field>

        <Field label="Password" htmlFor="password" required error={errors.password?.message}>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            aria-invalid={errors.password ? true : undefined}
            {...register('password')}
          />
        </Field>
        <PasswordRequirements value={password ?? ''} />

        <Controller
          control={control}
          name="acceptTerms"
          render={({ field }) => (
            <div className="space-y-1.5">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-muted-foreground">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  aria-invalid={errors.acceptTerms ? true : undefined}
                  className="mt-0.5"
                  data-testid="accept-terms"
                />
                <span>
                  I agree to the{' '}
                  <Link href="/terms" className="font-medium text-primary underline-offset-2 hover:underline">
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link href="/privacy" className="font-medium text-primary underline-offset-2 hover:underline">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
              {errors.acceptTerms ? (
                <p role="alert" className="text-[13px] font-medium text-error-foreground">
                  {errors.acceptTerms.message}
                </p>
              ) : null}
            </div>
          )}
        />

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} data-testid="register-submit">
          Create free account
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
