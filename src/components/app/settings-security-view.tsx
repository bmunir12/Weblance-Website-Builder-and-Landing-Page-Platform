'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Laptop,
  LogIn,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { PasswordInput, PasswordRequirements } from '@/components/auth/password-input';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { useApi } from '@/lib/client/hooks';
import { formatDateTime, timeAgo } from '@/lib/utils';

interface SecurityOverview {
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    lastSeenAt: string;
    expiresAt: string;
    isCurrent: boolean;
  }>;
  loginHistory: Array<{
    id: string;
    success: boolean;
    method: string;
    ipAddress: string | null;
    userAgent: string | null;
    failureReason: string | null;
    createdAt: string;
  }>;
  twoFactorEnabled: boolean;
  remainingRecoveryCodes: number;
  hasPassword: boolean;
}

const passwordFormSchema = z
  .object({
    currentPassword: z.string(),
    newPassword: z.string(),
    confirmPassword: z.string(),
  })
  .superRefine((values, ctx) => {
    if (values.newPassword.length < 10) {
      ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'Password must be at least 10 characters.' });
    } else if (!/[a-z]/.test(values.newPassword) || !/[A-Z]/.test(values.newPassword)) {
      ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'Password must include upper and lowercase letters.' });
    } else if (!/[0-9]/.test(values.newPassword) || !/[^A-Za-z0-9]/.test(values.newPassword)) {
      ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'Password must include a number and a symbol.' });
    }
    if (values.newPassword !== values.confirmPassword) {
      ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
  });
type PasswordFormValues = z.infer<typeof passwordFormSchema>;

function describeAgent(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Firefox\//.test(userAgent)
          ? 'Firefox'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : null;
  const os = /Windows/.test(userAgent)
    ? 'Windows'
    : /Android/.test(userAgent)
      ? 'Android'
      : /iPhone|iPad|iPod/.test(userAgent)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? 'Unknown device';
}

function RecoveryCodesPanel({
  codes,
  onDone,
  doneLabel = "I've saved my codes",
}: {
  codes: string[];
  onDone: () => void;
  doneLabel?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
      toast.success('Recovery codes copied to clipboard.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Copying failed. Select the codes and copy them manually.');
    }
  }

  function downloadCodes() {
    const blob = new Blob(
      [`Weblance recovery codes\nGenerated ${new Date().toISOString()}\n\n${codes.join('\n')}\n`],
      { type: 'text/plain;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'weblance-recovery-codes.txt';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4" data-testid="recovery-codes-panel">
      <FormAlert tone="warning">
        <span className="font-semibold">Save these recovery codes now.</span> They are shown only once. Each code lets you
        sign in once if you lose access to your authenticator app.
      </FormAlert>
      <ul className="grid grid-cols-2 gap-2 rounded-card border border-border bg-background p-3 font-mono text-sm sm:grid-cols-2" aria-label="Recovery codes">
        {codes.map((code) => (
          <li key={code} className="rounded-control bg-surface px-2.5 py-1.5 text-center tracking-widest text-foreground">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => void copyCodes()}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy codes'}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={downloadCodes}>
          <Download aria-hidden="true" />
          Download .txt
        </Button>
        <Button type="button" size="sm" onClick={onDone} data-testid="recovery-codes-done">
          {doneLabel}
        </Button>
      </div>
    </div>
  );
}

export function SecurityView() {
  const router = useRouter();
  const securityApi = useApi<SecurityOverview>('/api/users/me/security');
  const security = securityApi.data;

  // --- Password -----------------------------------------------------------
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: resolverFor<PasswordFormValues>(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const newPassword = watch('newPassword');

  const onChangePassword = handleSubmit(async (values) => {
    setPasswordError(null);
    try {
      const result = await apiFetch<{ success: boolean; message: string }>('/api/users/me/password', {
        method: 'POST',
        body: { currentPassword: values.currentPassword, newPassword: values.newPassword },
      });
      toast.success(result.message);
      reset();
      securityApi.reload();
    } catch (error) {
      if (applyFieldErrors(error, setError)) return;
      setPasswordError(errorMessage(error, 'We could not update your password. Please try again.'));
    }
  });

  // --- Two-factor setup ----------------------------------------------------
  const [setupData, setSetupData] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [startingSetup, setStartingSetup] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [recoveryDoneLabel, setRecoveryDoneLabel] = useState("I've saved my codes");

  async function startSetup() {
    setStartingSetup(true);
    setSetupError(null);
    setRecoveryCodes(null);
    try {
      const result = await apiFetch<{ secret: string; qrDataUrl: string }>('/api/users/me/2fa/setup', { method: 'POST' });
      setSetupData({ secret: result.secret, qrDataUrl: result.qrDataUrl });
      setSetupCode('');
    } catch (error) {
      setSetupError(errorMessage(error, 'We could not start two-factor setup. Please try again.'));
    } finally {
      setStartingSetup(false);
    }
  }

  async function enableTwoFactor(event: React.FormEvent) {
    event.preventDefault();
    setSetupError(null);
    if (!/^\d{6}$/.test(setupCode.trim())) {
      setSetupError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setEnabling(true);
    try {
      const result = await apiFetch<{ enabled: boolean; recoveryCodes: string[]; message: string }>('/api/users/me/2fa/enable', {
        method: 'POST',
        body: { code: setupCode.trim() },
      });
      setSetupData(null);
      setSetupCode('');
      setRecoveryDoneLabel("I've saved my codes");
      setRecoveryCodes(result.recoveryCodes);
      toast.success('Two-factor authentication enabled.');
      securityApi.reload();
      router.refresh();
    } catch (error) {
      setSetupError(errorMessage(error, 'That code was not accepted. Check your device clock and try the newest code.'));
    } finally {
      setEnabling(false);
    }
  }

  // --- Disable / regenerate dialog ----------------------------------------
  const [actionDialog, setActionDialog] = useState<'disable' | 'regenerate' | null>(null);
  const [actionPassword, setActionPassword] = useState('');
  const [actionCode, setActionCode] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  function openActionDialog(kind: 'disable' | 'regenerate') {
    setActionPassword('');
    setActionCode('');
    setActionError(null);
    setActionDialog(kind);
  }

  async function submitAction(event: React.FormEvent) {
    event.preventDefault();
    if (!actionDialog) return;
    setActionError(null);
    if (security?.hasPassword && !actionPassword) {
      setActionError('Enter your account password.');
      return;
    }
    if (actionCode.trim().length < 6) {
      setActionError('Enter a 6-digit authenticator code or a recovery code.');
      return;
    }
    setActionBusy(true);
    try {
      if (actionDialog === 'disable') {
        await apiFetch('/api/users/me/2fa/disable', {
          method: 'POST',
          body: { password: actionPassword, code: actionCode.trim() },
        });
        toast.success('Two-factor authentication has been disabled.');
        setActionDialog(null);
        setRecoveryCodes(null);
      } else {
        const result = await apiFetch<{ recoveryCodes: string[]; message: string }>('/api/users/me/2fa/recovery-codes', {
          method: 'POST',
          body: { password: actionPassword, code: actionCode.trim() },
        });
        setActionDialog(null);
        setRecoveryDoneLabel('Done');
        setRecoveryCodes(result.recoveryCodes);
        toast.success(result.message);
      }
      securityApi.reload();
      router.refresh();
    } catch (error) {
      setActionError(errorMessage(error, 'That did not work. Check your password and code and try again.'));
    } finally {
      setActionBusy(false);
    }
  }

  // --- Sessions ------------------------------------------------------------
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null);
  const [revokeOthersOpen, setRevokeOthersOpen] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);

  async function revokeSession(id: string) {
    setSessionBusyId(id);
    try {
      await apiFetch(`/api/users/me/sessions/${id}`, { method: 'DELETE' });
      toast.success('Session signed out.');
      securityApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSessionBusyId(null);
    }
  }

  async function revokeOthers() {
    setRevokingOthers(true);
    try {
      const result = await apiFetch<{ revokedSessions: number; message: string }>('/api/users/me/sessions/revoke-others', {
        method: 'POST',
      });
      toast.success(result.message);
      setRevokeOthersOpen(false);
      securityApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRevokingOthers(false);
    }
  }

  // --- Account deletion ----------------------------------------------------
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletePasswordError, setDeletePasswordError] = useState<string | null>(null);
  const [deleteConfirmError, setDeleteConfirmError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  function openDeleteDialog() {
    setDeletePassword('');
    setDeleteConfirmation('');
    setDeletePasswordError(null);
    setDeleteConfirmError(null);
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function submitDeleteAccount(event: React.FormEvent) {
    event.preventDefault();
    setDeleteError(null);
    setDeletePasswordError(null);
    setDeleteConfirmError(null);
    let invalid = false;
    if (security?.hasPassword && !deletePassword) {
      setDeletePasswordError('Enter your account password.');
      invalid = true;
    }
    if (deleteConfirmation !== 'DELETE') {
      setDeleteConfirmError('Type DELETE in capital letters to confirm.');
      invalid = true;
    }
    if (invalid) return;
    setDeletingAccount(true);
    try {
      const result = await apiFetch<{ deleted: boolean; deletedOrganizations: number }>('/api/users/me', {
        method: 'DELETE',
        body: { password: deletePassword, confirmation: deleteConfirmation },
      });
      setDeleteOpen(false);
      toast.success(
        result.deletedOrganizations > 0
          ? 'Your account and your solo organizations have been deleted.'
          : 'Your account has been deleted.',
      );
      router.replace('/');
      router.refresh();
    } catch (error) {
      setDeleteError(errorMessage(error, 'We could not delete your account. Please try again.'));
    } finally {
      setDeletingAccount(false);
    }
  }

  const otherSessions = security?.sessions.filter((session) => !session.isCurrent).length ?? 0;
  const passwordManaged = Boolean(security?.hasPassword);

  return (
    <div className="space-y-6" data-testid="settings-security">
      <PageHeader
        title="Security"
        description="Manage your password, two-factor authentication and the devices signed in to your account."
      />

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Password */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>{passwordManaged ? 'Change password' : 'Set a password'}</CardTitle>
                <CardDescription>
                  {passwordManaged
                    ? 'Changing your password signs out every other active session.'
                    : 'Your account uses single sign-on. Add a password to sign in with email as well.'}
                </CardDescription>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary-soft-foreground">
                <KeyRound className="size-4" aria-hidden="true" />
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={onChangePassword} className="space-y-4" noValidate>
              {passwordError ? <FormAlert>{passwordError}</FormAlert> : null}
              {passwordManaged ? (
                <Field label="Current password" htmlFor="current-password" required error={errors.currentPassword?.message}>
                  <PasswordInput
                    id="current-password"
                    autoComplete="current-password"
                    aria-invalid={errors.currentPassword ? true : undefined}
                    {...register('currentPassword', { required: 'Enter your current password.' })}
                  />
                </Field>
              ) : null}
              <Field label="New password" htmlFor="new-password" required error={errors.newPassword?.message}>
                <PasswordInput
                  id="new-password"
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  aria-invalid={errors.newPassword ? true : undefined}
                  {...register('newPassword')}
                />
              </Field>
              <PasswordRequirements value={newPassword ?? ''} />
              <Field label="Confirm new password" htmlFor="confirm-password" required error={errors.confirmPassword?.message}>
                <PasswordInput
                  id="confirm-password"
                  autoComplete="new-password"
                  aria-invalid={errors.confirmPassword ? true : undefined}
                  {...register('confirmPassword')}
                />
              </Field>
              <Button type="submit" loading={isSubmitting} data-testid="change-password-submit">
                {passwordManaged ? 'Update password' : 'Set password'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Two-factor */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle className="flex flex-wrap items-center gap-2">
                  Two-factor authentication
                  {security ? (
                    security.twoFactorEnabled ? (
                      <Badge tone="success">Enabled</Badge>
                    ) : (
                      <Badge tone="warning">Not enabled</Badge>
                    )
                  ) : null}
                </CardTitle>
                <CardDescription>
                  Require a 6-digit code from an authenticator app in addition to your password whenever you sign in.
                </CardDescription>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-success-soft text-success-foreground">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!security ? (
              <div className="skeleton h-24 rounded-card" aria-hidden="true" />
            ) : recoveryCodes ? (
              <RecoveryCodesPanel
                codes={recoveryCodes}
                doneLabel={recoveryDoneLabel}
                onDone={() => {
                  setRecoveryCodes(null);
                  securityApi.reload();
                }}
              />
            ) : setupData ? (
              <form onSubmit={enableTwoFactor} className="space-y-4" data-testid="two-factor-setup">
                {setupError ? <FormAlert>{setupError}</FormAlert> : null}
                <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
                  <li>Scan this QR code with your authenticator app (Google Authenticator, 1Password, Authy…).</li>
                  <li>Enter the 6-digit code the app shows for Weblance.</li>
                </ol>
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={setupData.qrDataUrl}
                    alt="QR code to add Weblance to your authenticator app"
                    className="size-44 shrink-0 rounded-card border border-border bg-white p-2"
                    data-testid="two-factor-qr"
                  />
                  <div className="w-full min-w-0 space-y-3">
                    <div>
                      <p className="text-[13px] font-medium text-foreground">Can&apos;t scan the code?</p>
                      <p className="mt-1 text-[13px] text-muted-foreground">Enter this setup key manually:</p>
                      <code className="mt-1.5 block break-all rounded-field border border-border bg-background px-2.5 py-2 font-mono text-[13px] tracking-wider text-foreground" data-testid="two-factor-secret">
                        {setupData.secret}
                      </code>
                    </div>
                    <Field label="Authentication code" htmlFor="setup-code" required>
                      <Input
                        id="setup-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="123456"
                        maxLength={6}
                        value={setupCode}
                        onChange={(event) => setSetupCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="font-mono tracking-[0.3em]"
                        data-testid="two-factor-setup-code"
                      />
                    </Field>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={enabling} disabled={setupCode.length !== 6} data-testid="two-factor-enable-submit">
                    Verify &amp; enable
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={enabling}
                    onClick={() => {
                      setSetupData(null);
                      setSetupError(null);
                      setSetupCode('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : security.twoFactorEnabled ? (
              <>
                {setupError ? <FormAlert>{setupError}</FormAlert> : null}
                <div className="flex items-start gap-3 rounded-card border border-border bg-background p-3.5 text-sm">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-foreground" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-medium text-foreground">Your account is protected with two-factor authentication.</p>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      {security.remainingRecoveryCodes} unused recovery code{security.remainingRecoveryCodes === 1 ? '' : 's'} remaining.
                      {security.remainingRecoveryCodes <= 2
                        ? ' Generate a new set soon so you never get locked out.'
                        : ' Keep them somewhere safe and offline.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => openActionDialog('regenerate')} data-testid="two-factor-regenerate">
                    <RefreshCw aria-hidden="true" />
                    Regenerate recovery codes
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openActionDialog('disable')}
                    className="text-muted-foreground hover:bg-error-soft hover:text-error-foreground"
                    data-testid="two-factor-disable"
                  >
                    <ShieldOff aria-hidden="true" />
                    Disable two-factor
                  </Button>
                </div>
              </>
            ) : (
              <>
                {setupError ? <FormAlert>{setupError}</FormAlert> : null}
                <div className="flex items-start gap-3 rounded-card border border-warning/25 bg-warning-soft/60 p-3.5 text-sm">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-foreground" aria-hidden="true" />
                  <p className="text-[13px] leading-relaxed text-foreground">
                    Your account is protected by your password only. Add a second factor to stop account takeovers even if
                    your password leaks.
                  </p>
                </div>
                <Button onClick={() => void startSetup()} loading={startingSetup} data-testid="two-factor-start">
                  <ShieldCheck aria-hidden="true" />
                  Set up two-factor authentication
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Active sessions */}
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Active sessions</CardTitle>
            <CardDescription>Devices currently signed in to your account. Revoke any session you don&apos;t recognise.</CardDescription>
          </div>
          {otherSessions > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setRevokeOthersOpen(true)} data-testid="revoke-others">
              Sign out other sessions
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {!security ? (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1].map((index) => (
                <div key={index} className="skeleton h-16 rounded-card" />
              ))}
            </div>
          ) : security.sessions.length === 0 ? (
            <EmptyState compact icon={MonitorSmartphone} title="No active sessions" description="Sessions appear here when you sign in." />
          ) : (
            <ul className="divide-y divide-border">
              {security.sessions.map((session) => {
                const mobile = /Mobile|Android|iPhone|iPad/.test(session.userAgent ?? '');
                const Icon = mobile ? Smartphone : Laptop;
                return (
                  <li
                    key={session.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    data-testid={session.isCurrent ? 'session-current' : 'session-other'}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-surface-hover text-muted-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                          {describeAgent(session.userAgent)}
                          {session.isCurrent ? <Badge tone="success">This device</Badge> : null}
                        </p>
                        <p className="text-[13px] text-muted-foreground">
                          {session.ipAddress ?? 'Unknown IP'} · Signed in {formatDateTime(session.createdAt)}
                        </p>
                        <p className="text-xs text-subtle-foreground">
                          Last active {timeAgo(session.lastSeenAt)} · Expires {formatDateTime(session.expiresAt)}
                        </p>
                      </div>
                    </div>
                    {!session.isCurrent ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="self-start sm:self-auto"
                        loading={sessionBusyId === session.id}
                        onClick={() => void revokeSession(session.id)}
                        aria-label={`Revoke session for ${describeAgent(session.userAgent)}`}
                      >
                        Revoke
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Login history */}
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Recent sign-in activity</CardTitle>
            <CardDescription>Your last 20 sign-in attempts, including failed ones. Not sure about an attempt? Change your password.</CardDescription>
          </div>
          <Button variant="ghost" size="iconSm" onClick={securityApi.reload} aria-label="Refresh security information" loading={securityApi.loading && Boolean(security)}>
            {!(securityApi.loading && Boolean(security)) ? <RefreshCw aria-hidden="true" /> : null}
          </Button>
        </CardHeader>
        <CardContent>
          {!security ? (
            <div className="skeleton h-40 rounded-card" aria-hidden="true" />
          ) : securityApi.error && !security ? (
            <FormAlert>{securityApi.error}</FormAlert>
          ) : security.loginHistory.length === 0 ? (
            <EmptyState compact icon={LogIn} title="No sign-in activity yet" description="Sign-in attempts are recorded here as they happen." />
          ) : (
            <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-subtle-foreground">
                    <th scope="col" className="py-2 pr-4 font-semibold">When</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Result</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Method</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">IP address</th>
                    <th scope="col" className="py-2 font-semibold">Device</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {security.loginHistory.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-muted-foreground">{formatDateTime(entry.createdAt)}</td>
                      <td className="py-2.5 pr-4">
                        {entry.success ? (
                          <Badge tone="success">Success</Badge>
                        ) : (
                          <Badge tone="error" title={entry.failureReason ?? undefined}>
                            Failed
                          </Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 capitalize text-foreground">{entry.method.toLowerCase().replace(/_/g, ' ')}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs text-muted-foreground">{entry.ipAddress ?? '—'}</td>
                      <td className="py-2.5 text-muted-foreground">{describeAgent(entry.userAgent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete account */}
      <Card className="border-error/30 xl:col-span-2">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-error-foreground">Delete account</CardTitle>
              <CardDescription>
                Permanently delete your Weblance account and personal data. Organizations you solely own are removed too;
                if other members still belong to an organization you own, transfer ownership or remove them first.
              </CardDescription>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-error-soft text-error-foreground">
              <Trash2 className="size-4" aria-hidden="true" />
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              This action cannot be undone. Your profile, sessions, recovery codes and login history are permanently removed.
            </p>
            <Button
              type="button"
              variant="destructive"
              onClick={openDeleteDialog}
              className="shrink-0 self-start sm:self-auto"
              data-testid="open-delete-account"
            >
              <Trash2 aria-hidden="true" />
              Delete account
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Disable / regenerate dialog */}
      <Dialog
        open={actionDialog !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setActionDialog(null);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{actionDialog === 'disable' ? 'Disable two-factor authentication?' : 'Regenerate recovery codes'}</DialogTitle>
            <DialogDescription>
              {actionDialog === 'disable'
                ? 'Your account will be protected by your password only. All unused recovery codes stop working.'
                : 'New codes are generated and every existing recovery code stops working immediately.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitAction} className="space-y-4" noValidate>
            {actionError ? <FormAlert>{actionError}</FormAlert> : null}
            {security?.hasPassword ? (
              <Field label="Account password" htmlFor="action-password" required>
                <PasswordInput
                  id="action-password"
                  autoComplete="current-password"
                  value={actionPassword}
                  onChange={(event) => setActionPassword(event.target.value)}
                />
              </Field>
            ) : null}
            <Field
              label="Authenticator or recovery code"
              htmlFor="action-code"
              required
              hint="Enter a current 6-digit code from your authenticator app, or one unused recovery code."
            >
              <Input
                id="action-code"
                autoComplete="one-time-code"
                placeholder="123456 or XXXX-XXXX"
                value={actionCode}
                onChange={(event) => setActionCode(event.target.value)}
                className="font-mono tracking-widest"
                data-testid="two-factor-action-code"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={actionBusy} onClick={() => setActionDialog(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={actionDialog === 'disable' ? 'destructive' : 'primary'}
                loading={actionBusy}
                data-testid="two-factor-action-submit"
              >
                {actionDialog === 'disable' ? 'Disable two-factor' : 'Generate new codes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={revokeOthersOpen}
        onOpenChange={(open) => {
          if (!revokingOthers) setRevokeOthersOpen(open);
        }}
        title="Sign out all other sessions?"
        description={`${otherSessions} other active session${otherSessions === 1 ? '' : 's'} will be signed out immediately. This device stays signed in.`}
        confirmLabel="Sign out other sessions"
        destructive={false}
        loading={revokingOthers}
        onConfirm={revokeOthers}
      />

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deletingAccount) setDeleteOpen(open);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This permanently removes your profile, sessions and any organizations where you are the only member. This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitDeleteAccount} className="space-y-4" noValidate>
            {deleteError ? <FormAlert>{deleteError}</FormAlert> : null}
            {security?.hasPassword ? (
              <Field
                label="Current password"
                htmlFor="delete-account-password"
                required
                error={deletePasswordError ?? undefined}
              >
                <PasswordInput
                  id="delete-account-password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(event) => setDeletePassword(event.target.value)}
                  aria-invalid={deletePasswordError ? true : undefined}
                />
              </Field>
            ) : null}
            <Field
              label="Type DELETE to confirm"
              htmlFor="delete-account-confirmation"
              required
              error={deleteConfirmError ?? undefined}
              hint="Enter DELETE in capital letters. This cannot be undone."
            >
              <Input
                id="delete-account-confirmation"
                autoComplete="off"
                placeholder="DELETE"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                className="font-mono tracking-widest"
                aria-invalid={deleteConfirmError ? true : undefined}
                data-testid="delete-account-confirmation"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={deletingAccount} onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" loading={deletingAccount} data-testid="delete-account-submit">
                <Trash2 aria-hidden="true" />
                Delete account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
