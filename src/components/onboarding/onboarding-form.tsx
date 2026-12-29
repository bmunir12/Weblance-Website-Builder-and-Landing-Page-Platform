'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Building2, Check, LogOut, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Logo } from '@/components/ui/logo';
import { Button } from '@/components/ui/button';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';

const formSchema = z.object({
  name: z.string().trim().min(2, 'Organization name must be at least 2 characters.').max(60, 'Organization name must be at most 60 characters.'),
  workspaceName: z
    .string()
    .trim()
    .max(60, 'Workspace name must be at most 60 characters.')
    .refine((value) => value.length === 0 || value.length >= 2, 'Workspace name must be at least 2 characters.'),
});
type FormValues = z.infer<typeof formSchema>;

const BENEFITS = [
  'Free plan forever — 2 websites and 5 pages each',
  'Invite teammates with six granular roles',
  'Organization-wide audit log and activity history',
  'Two-factor authentication and session control',
];

export function OnboardingForm({ userName, userEmail }: { userName: string; userEmail: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: resolverFor<FormValues>(formSchema),
    defaultValues: { name: '', workspaceName: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const body: { name: string; workspaceName?: string } = { name: values.name };
      if (values.workspaceName.trim()) body.workspaceName = values.workspaceName.trim();
      await apiFetch('/api/organizations', { method: 'POST', body });
      toast.success('Your workspace is ready!');
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      if (applyFieldErrors(error, setError)) {
        setFormError('Please check the highlighted fields.');
        return;
      }
      setFormError(errorMessage(error, 'We could not create your organization. Please try again.'));
    }
  });

  async function signOut() {
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Navigating to login is still the right outcome.
    }
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Logo />
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={signingOut}
          className="inline-flex items-center gap-1.5 rounded-field px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-60"
        >
          <LogOut className="size-4" aria-hidden="true" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </header>

      <main id="main-content" className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-8 px-4 pb-16 pt-4 sm:px-6 lg:flex-row lg:items-center lg:gap-14">
        <div className="mx-auto w-full max-w-lg lg:flex-1">
          <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary-soft-foreground">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Step 1 of 1 · Set up your organization
          </span>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Welcome, {userName.split(' ')[0]}! Let&apos;s set up your workspace.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Organizations hold your team, billing and websites. You can create more workspaces inside it later to keep
            brands, clients or campaigns separate.
          </p>

          <form
            onSubmit={onSubmit}
            className="mt-8 space-y-4 rounded-section border border-border bg-surface p-5 shadow-card sm:p-6"
            noValidate
          >
            {formError ? <FormAlert>{formError}</FormAlert> : null}
            <Field
              label="Organization name"
              htmlFor="name"
              required
              error={errors.name?.message}
              hint="Usually your company or client name. You can change this later."
            >
              <Input
                id="name"
                autoComplete="organization"
                placeholder="Acme Inc."
                autoFocus
                aria-invalid={errors.name ? true : undefined}
                {...register('name')}
              />
            </Field>
            <Field
              label="First workspace name"
              htmlFor="workspaceName"
              error={errors.workspaceName?.message}
              hint="Optional. Defaults to “Default workspace”."
            >
              <Input
                id="workspaceName"
                placeholder="Marketing site"
                aria-invalid={errors.workspaceName ? true : undefined}
                {...register('workspaceName')}
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={isSubmitting} data-testid="create-org-submit">
              <Building2 aria-hidden="true" />
              Create organization
            </Button>
            <p className="text-center text-[13px] text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{userEmail}</span>
            </p>
          </form>
        </div>

        <aside className="mx-auto hidden w-full max-w-sm rounded-section border border-border bg-surface p-6 shadow-card lg:block">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Included on Free</p>
          <h2 className="mt-2 font-display text-xl font-bold text-foreground">Everything you need to get going</h2>
          <ul className="mt-5 space-y-3.5">
            {BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-foreground">
                  <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-card bg-background p-4 text-[13px] leading-relaxed text-muted-foreground">
            Were you invited to an existing team? Ask the person who invited you to resend the invitation link, then
            open that link while signed in.
          </div>
        </aside>
      </main>
    </div>
  );
}
