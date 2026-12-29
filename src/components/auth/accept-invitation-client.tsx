'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Building2, CalendarClock, Mail, ShieldAlert, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';

interface InvitationPreview {
  organizationName: string;
  inviterName: string;
  email: string;
  role: string;
  workspaceName: string | null;
  expiresAt: string;
  existingUser: boolean;
}

export function AcceptInvitationClient({
  token,
  signedInEmail,
  signedInName,
}: {
  token: string;
  signedInEmail: string | null;
  signedInName: string | null;
}) {
  const router = useRouter();
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const { data, error, loading, reload } = useApi<{ invitation: InvitationPreview }>(
    token ? `/api/invitations/${encodeURIComponent(token)}` : null,
  );

  const invitation = data?.invitation ?? null;
  const nextPath = `/accept-invitation?token=${encodeURIComponent(token)}`;
  const emailMatches =
    Boolean(invitation && signedInEmail) && invitation?.email.trim().toLowerCase() === signedInEmail?.trim().toLowerCase();

  async function accept() {
    setAccepting(true);
    setAcceptError(null);
    try {
      await apiFetch(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' });
      toast.success(`You joined ${invitation?.organizationName ?? 'the organization'}!`);
      router.replace('/dashboard');
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'ACCOUNT_MISMATCH') reload();
      setAcceptError(errorMessage(e, 'We could not accept this invitation. Please try again.'));
      setAccepting(false);
    }
  }

  async function switchAccount() {
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Even if the request fails, sending the browser to login is the right next step.
    }
    const query = new URLSearchParams({ next: nextPath });
    if (invitation?.email) query.set('email', invitation.email);
    router.replace(`/login?${query.toString()}`);
    router.refresh();
  }

  if (!token) {
    return (
      <div className="space-y-5 text-center sm:text-left">
        <span className="inline-flex size-12 items-center justify-center rounded-card bg-error-soft text-error-foreground">
          <ShieldAlert className="size-6" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground">Invalid invitation link</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          This link is missing its invitation token. Open the link from your invitation email again, or ask the
          organization to resend it.
        </p>
        <Link href="/login" className={cn(buttonVariants({ variant: 'secondary' }), 'w-full')}>
          Go to sign in
        </Link>
      </div>
    );
  }

  if (loading && !invitation) {
    return (
      <div className="py-10">
        <Spinner label="Loading invitation…" />
      </div>
    );
  }

  if (error || !invitation) {
    return (
      <div className="space-y-5" data-testid="invitation-invalid">
        <span className="inline-flex size-12 items-center justify-center rounded-card bg-error-soft text-error-foreground">
          <ShieldAlert className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground">This invitation isn&apos;t available</h1>
          <p className="text-sm leading-relaxed text-muted-foreground" role="alert">
            {error ?? 'This invitation link is invalid or has expired. Ask the organization to send a new one.'}
          </p>
        </div>
        <Link href="/login" className={cn(buttonVariants({ variant: 'secondary' }), 'w-full')}>
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="invitation-preview">
      <span className="inline-flex size-12 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
        <UserPlus className="size-6" aria-hidden="true" />
      </span>
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]">
          Join {invitation.organizationName}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {invitation.inviterName} invited you to collaborate on Weblance.
        </p>
      </div>

      <dl className="divide-y divide-border rounded-card border border-border bg-surface text-sm shadow-card">
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <Building2 className="size-4" aria-hidden="true" /> Organization
          </dt>
          <dd className="text-right font-semibold text-foreground">{invitation.organizationName}</dd>
        </div>
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <Mail className="size-4" aria-hidden="true" /> Invited email
          </dt>
          <dd className="break-all text-right font-medium text-foreground">{invitation.email}</dd>
        </div>
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-muted-foreground">Role</dt>
          <dd className="text-right">
            <Badge tone="primary">{ROLE_LABELS[invitation.role] ?? invitation.role}</Badge>
            <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-muted-foreground">
              {ROLE_DESCRIPTIONS[invitation.role] ?? ''}
            </p>
          </dd>
        </div>
        {invitation.workspaceName ? (
          <div className="flex items-start justify-between gap-4 px-4 py-3">
            <dt className="text-muted-foreground">Workspace</dt>
            <dd className="text-right font-medium text-foreground">{invitation.workspaceName}</dd>
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <CalendarClock className="size-4" aria-hidden="true" /> Expires
          </dt>
          <dd className="text-right text-foreground">{formatDate(invitation.expiresAt, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</dd>
        </div>
      </dl>

      {signedInEmail ? (
        emailMatches ? (
          <div className="space-y-3">
            {acceptError ? <FormAlert>{acceptError}</FormAlert> : null}
            <Button size="lg" className="w-full" loading={accepting} onClick={() => void accept()} data-testid="accept-invitation">
              Accept invitation
            </Button>
            <p className="text-center text-[13px] text-muted-foreground">
              Signed in as {signedInName} ({signedInEmail})
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <FormAlert tone="warning">
              You are signed in as <span className="font-semibold">{signedInEmail}</span>, but this invitation was sent to{' '}
              <span className="font-semibold">{invitation.email}</span>. Sign in with the invited email address to accept it.
            </FormAlert>
            <Button variant="secondary" size="lg" className="w-full" loading={signingOut} onClick={() => void switchAccount()}>
              Sign out and switch account
            </Button>
          </div>
        )
      ) : (
        <div className="space-y-3">
          <Link
            href={`/login?next=${encodeURIComponent(nextPath)}&email=${encodeURIComponent(invitation.email)}`}
            className={cn(buttonVariants({ size: 'lg' }), 'w-full')}
            data-testid="invitation-signin"
          >
            Sign in to accept
          </Link>
          <Link
            href={`/register?next=${encodeURIComponent(nextPath)}`}
            className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }), 'w-full')}
            data-testid="invitation-register"
          >
            New to Weblance? Create an account
          </Link>
          <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
            Use <span className="font-medium text-foreground">{invitation.email}</span> when you create your account. After
            verifying your email you&apos;ll be brought straight back here to accept.
          </p>
        </div>
      )}
    </div>
  );
}
