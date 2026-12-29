'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Building2, Crown, LogOut, Settings2, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { useSession } from '@/components/app/session-provider';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FormAlert } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { useApi } from '@/lib/client/hooks';
import { ROLE_LABELS } from '@/lib/constants';
import { organizationNameSchema, slugSchema } from '@/lib/validation/common';

const generalSchema = z.object({ name: organizationNameSchema, slug: slugSchema });
type GeneralValues = z.infer<typeof generalSchema>;

interface OrganizationResponse {
  organization: { id: string; name: string; slug: string; status: string; createdAt: string; ownerId: string };
  role: string;
  counts: { members: number; workspaces: number; websites: number };
}

export function OrganizationSettingsView() {
  const { context, can, role } = useSession();
  const router = useRouter();
  const orgId = context.activeOrganizationId;
  const orgApi = useApi<OrganizationResponse>(orgId ? `/api/organizations/${orgId}` : null);
  const org = orgApi.data?.organization;
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [dialogBusy, setDialogBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<GeneralValues>({
    resolver: resolverFor<GeneralValues>(generalSchema),
    defaultValues: { name: context.activeOrganization?.name ?? '', slug: context.activeOrganization?.slug ?? '' },
  });

  useEffect(() => {
    if (org) reset({ name: org.name, slug: org.slug });
  }, [org, reset]);

  const onSaveGeneral = handleSubmit(async (values) => {
    if (!orgId) return;
    setGeneralError(null);
    try {
      await apiFetch(`/api/organizations/${orgId}`, { method: 'PATCH', body: values });
      toast.success('Organization updated.');
      reset(values);
      router.refresh();
      orgApi.reload();
    } catch (error) {
      if (applyFieldErrors(error, setError)) return;
      setGeneralError(errorMessage(error, 'We could not update the organization.'));
    }
  });

  async function leaveOrganization() {
    if (!orgId) return;
    setDialogBusy(true);
    try {
      await apiFetch(`/api/organizations/${orgId}/leave`, { method: 'POST' });
      toast.success('You left the organization.');
      setLeaveOpen(false);
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDialogBusy(false);
    }
  }

  async function deleteOrganization() {
    if (!orgId) return;
    setDialogBusy(true);
    try {
      await apiFetch(`/api/organizations/${orgId}`, { method: 'DELETE', body: { confirmation: deleteConfirm } });
      toast.success('Organization deleted.');
      setDeleteOpen(false);
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'VALIDATION_ERROR') {
        toast.error(error.details?.[0]?.message ?? error.message);
      } else {
        toast.error(errorMessage(error));
      }
    } finally {
      setDialogBusy(false);
    }
  }

  const isOwner = role === 'OWNER';
  const canUpdate = can('org:update');
  const canDelete = can('org:delete');
  const orgName = org?.name ?? context.activeOrganization?.name ?? '';

  return (
    <div className="space-y-6" data-testid="settings-organization">
      <PageHeader
        title="Organization"
        description="Organization-wide settings. Members, roles, invitations and ownership transfer live on the Team page."
        actions={
          <>
            <Link href="/team" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              <Users aria-hidden="true" />
              Manage team
            </Link>
            <Link href="/activity" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              View activity
            </Link>
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Building2 className="size-4 text-primary" aria-hidden="true" />
            Organization overview
          </CardTitle>
          <CardDescription>What this organization currently contains.</CardDescription>
        </CardHeader>
        <CardContent>
          {orgApi.loading && !org ? (
            <div className="grid gap-3 sm:grid-cols-3" aria-hidden="true">
              {[0, 1, 2].map((index) => (
                <div key={index} className="skeleton h-20 rounded-card" />
              ))}
            </div>
          ) : orgApi.error && !org ? (
            <FormAlert>{orgApi.error}</FormAlert>
          ) : org ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-card border border-border bg-background px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground">Members</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-foreground">{orgApi.data?.counts.members ?? 0}</p>
              </div>
              <div className="rounded-card border border-border bg-background px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground">Workspaces</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-foreground">{orgApi.data?.counts.workspaces ?? 0}</p>
              </div>
              <div className="rounded-card border border-border bg-background px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground">Websites</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-foreground">{orgApi.data?.counts.websites ?? 0}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground sm:col-span-3">
                <span>Your role:</span>
                <Badge tone={isOwner ? 'primary' : 'neutral'}>
                  {isOwner ? <Crown className="size-3" aria-hidden="true" /> : null}
                  {ROLE_LABELS[role] ?? role}
                </Badge>
                <span className="text-subtle-foreground">·</span>
                <span>
                  Status: <span className="font-medium text-foreground">{org.status === 'ACTIVE' ? 'Active' : org.status.toLowerCase()}</span>
                </span>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* General */}
      <Card>
        <CardHeader>
          <CardTitle>General</CardTitle>
          <CardDescription>
            {canUpdate
              ? 'Your organization name appears across the app and in emails to members. The slug is used for workspace URLs.'
              : `Only owners and administrators can rename the organization. You are signed in as ${ROLE_LABELS[role] ?? role}.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSaveGeneral} className="max-w-xl space-y-4" noValidate>
            {generalError ? <FormAlert>{generalError}</FormAlert> : null}
            <Field label="Organization name" htmlFor="org-name" required error={errors.name?.message}>
              <Input
                id="org-name"
                disabled={!canUpdate}
                maxLength={60}
                aria-invalid={errors.name ? true : undefined}
                {...register('name')}
                data-testid="org-name-input"
              />
            </Field>
            <Field
              label="URL slug"
              htmlFor="org-slug"
              required
              error={errors.slug?.message}
              hint={
                <>
                  Lowercase letters, numbers and hyphens. Preview: <span className="font-mono">weblance.app/{'{slug}'}</span>
                </>
              }
            >
              <Input
                id="org-slug"
                disabled={!canUpdate}
                maxLength={40}
                className="font-mono"
                aria-invalid={errors.slug ? true : undefined}
                {...register('slug')}
                data-testid="org-slug-input"
              />
            </Field>
            {canUpdate ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <Button type="submit" loading={isSubmitting} disabled={!isDirty || !org} data-testid="org-save">
                  Save changes
                </Button>
                {isDirty && org ? (
                  <Button type="button" variant="ghost" onClick={() => reset({ name: org.name, slug: org.slug })}>
                    Discard
                  </Button>
                ) : null}
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {/* Danger zone */}
      <Card className="border-error/30">
        <CardHeader>
          <CardTitle className="text-error-foreground">Danger zone</CardTitle>
          <CardDescription>These actions affect your whole organization and cannot always be undone.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          <div className="flex flex-col gap-3 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">Leave organization</p>
              <p className="max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                {isOwner
                  ? 'As the owner you cannot leave. Transfer ownership to another member first on the Team page.'
                  : 'Immediately lose access to this organization, its workspaces and websites.'}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={isOwner}
              onClick={() => setLeaveOpen(true)}
              className="shrink-0 self-start sm:self-auto"
              data-testid="leave-org"
            >
              <LogOut aria-hidden="true" />
              Leave organization
            </Button>
          </div>
          <div className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">Delete organization</p>
              <p className="max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                {canDelete
                  ? 'Soft-deletes the organization and removes it for every member. Billing and data are retained for audit purposes.'
                  : 'Only the organization owner can delete it. Transfer ownership if you are stepping away.'}
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              disabled={!canDelete}
              onClick={() => {
                setDeleteConfirm('');
                setDeleteOpen(true);
              }}
              className="shrink-0 self-start sm:self-auto"
              data-testid="delete-org"
            >
              <Trash2 aria-hidden="true" />
              Delete organization
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/settings/workspaces" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <Settings2 aria-hidden="true" />
          Workspace settings
        </Link>
        <Link href="/settings/billing" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          Plan &amp; usage
        </Link>
      </div>

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={(open) => {
          if (!dialogBusy) setLeaveOpen(open);
        }}
        title={`Leave ${orgName}?`}
        description="You will lose access to its workspaces, websites and data immediately. You can only rejoin if someone invites you again."
        confirmLabel="Leave organization"
        loading={dialogBusy}
        onConfirm={leaveOrganization}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!dialogBusy) setDeleteOpen(open);
        }}
        title={`Delete ${orgName}?`}
        description={
          <>
            This removes the organization for all members. Type <span className="font-semibold text-foreground">{orgName}</span> below to
            confirm.
          </>
        }
        confirmLabel="Delete organization"
        loading={dialogBusy}
        confirmDisabled={deleteConfirm.trim().toLowerCase() !== orgName.trim().toLowerCase()}
        onConfirm={deleteOrganization}
      >
        <Field label="Organization name" htmlFor="delete-org-confirm" required>
          <Input
            id="delete-org-confirm"
            value={deleteConfirm}
            onChange={(event) => setDeleteConfirm(event.target.value)}
            placeholder={orgName}
            autoComplete="off"
            data-testid="delete-org-confirm"
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
