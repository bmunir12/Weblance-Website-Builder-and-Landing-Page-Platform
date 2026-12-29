'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowLeft, Building2, FolderKanban, RefreshCw, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { useSession } from '@/components/app/session-provider';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, FormAlert } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { ApiClientError, apiFetch, errorMessage } from '@/lib/client/api';
import { applyFieldErrors, resolverFor } from '@/lib/client/forms';
import { useApi } from '@/lib/client/hooks';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, WORKSPACE_ROLES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { workspaceNameSchema } from '@/lib/validation/common';

const editSchema = z.object({
  name: workspaceNameSchema,
  description: z.string().trim().max(200, 'Description must be at most 200 characters.'),
});
type EditValues = z.infer<typeof editSchema>;

interface WorkspaceDetail {
  workspace: {
    id: string;
    organizationId: string;
    organizationName: string;
    name: string;
    slug: string;
    description: string | null;
    isDefault: boolean;
    createdAt: string;
  };
  role: string;
  orgRole: string;
  permissions: string[];
  members: Array<{
    id: string;
    userId: string;
    role: string;
    createdAt: string;
    user: { id: string; name: string; email: string; avatarUrl: string | null };
    implicit: boolean;
  }>;
}

interface OrgMember {
  id: string;
  userId: string;
  role: string;
  user: { id: string; name: string; email: string; avatarUrl: string | null };
}

export function WorkspaceDetailView({ workspaceId }: { workspaceId: string }) {
  const { context, can } = useSession();
  const router = useRouter();
  const detailApi = useApi<WorkspaceDetail>(`/api/workspaces/${encodeURIComponent(workspaceId)}`);
  const detail = detailApi.data;
  const orgId = detail?.workspace.organizationId ?? context.activeOrganizationId;

  const canManage = Boolean(detail?.permissions.includes('workspace:update'));
  const canDelete = Boolean(detail?.permissions.includes('workspace:delete'));

  // Org members are only needed to grant workspace access.
  const orgMembersApi = useApi<{ members: OrgMember[] }>(
    orgId && canManage && can('member:read') ? `/api/organizations/${orgId}/members` : null,
  );
  const orgMembers = orgMembersApi.data?.members ?? [];

  // --- Settings form -------------------------------------------------------
  const [editError, setEditError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<EditValues>({
    resolver: resolverFor<EditValues>(editSchema),
    defaultValues: { name: '', description: '' },
  });

  useEffect(() => {
    if (detail) reset({ name: detail.workspace.name, description: detail.workspace.description ?? '' });
  }, [detail, reset]);

  const onSave = handleSubmit(async (values) => {
    setEditError(null);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}`, {
        method: 'PATCH',
        body: { name: values.name, description: values.description.trim() ? values.description.trim() : null },
      });
      toast.success('Workspace updated.');
      reset(values);
      detailApi.reload();
      router.refresh();
    } catch (error) {
      if (applyFieldErrors(error, setError)) return;
      setEditError(errorMessage(error, 'We could not update the workspace.'));
    }
  });

  // --- Members ---------------------------------------------------------------
  const [addUserId, setAddUserId] = useState('');
  const [addRole, setAddRole] = useState('EDITOR');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null);

  const explicitUserIds = new Set((detail?.members ?? []).map((member) => member.userId));
  const addableMembers = orgMembers.filter((member) => !explicitUserIds.has(member.userId));
  const selectedAddUser = addableMembers.some((member) => member.userId === addUserId) ? addUserId : (addableMembers[0]?.userId ?? '');

  async function addMember(event: React.FormEvent) {
    event.preventDefault();
    setAddError(null);
    if (!selectedAddUser) {
      setAddError('Choose an organization member to add.');
      return;
    }
    setAdding(true);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/members`, {
        method: 'POST',
        body: { userId: selectedAddUser, role: addRole },
      });
      toast.success('Workspace access granted.');
      setAddUserId('');
      detailApi.reload();
    } catch (error) {
      setAddError(errorMessage(error, 'We could not add that member.'));
    } finally {
      setAdding(false);
    }
  }

  async function changeMemberRole(memberId: string, role: string) {
    if (memberBusyId) return;
    setMemberBusyId(memberId);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/members/${memberId}`, { method: 'PATCH', body: { role } });
      toast.success(`Workspace role updated to ${ROLE_LABELS[role] ?? role}.`);
      detailApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setMemberBusyId(null);
    }
  }

  async function removeMember(memberId: string, name: string) {
    if (memberBusyId) return;
    setMemberBusyId(memberId);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/members/${memberId}`, { method: 'DELETE' });
      toast.success(`${name} no longer has explicit access to this workspace.`);
      detailApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setMemberBusyId(null);
    }
  }

  // --- Delete workspace --------------------------------------------------------
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const workspaceName = detail?.workspace.name ?? '';

  async function deleteWorkspace() {
    setDeleting(true);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}`, { method: 'DELETE', body: { confirmation: deleteConfirm } });
      toast.success('Workspace deleted.');
      setDeleteOpen(false);
      router.replace('/settings/workspaces');
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'VALIDATION_ERROR') {
        toast.error(error.details?.[0]?.message ?? error.message);
      } else {
        toast.error(errorMessage(error));
      }
    } finally {
      setDeleting(false);
    }
  }

  if (detailApi.loading && !detail) {
    return (
      <div className="space-y-6" aria-hidden="true">
        <div className="skeleton h-9 w-64 rounded-field" />
        <div className="skeleton h-40 rounded-card" />
        <div className="skeleton h-56 rounded-card" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        <Link href="/settings/workspaces" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2')}>
          <ArrowLeft aria-hidden="true" /> All workspaces
        </Link>
        <EmptyState
          icon={RefreshCw}
          title="This workspace isn't available"
          description={detailApi.error ?? 'It may have been deleted, or you no longer have access to it.'}
          action={
            <Button variant="secondary" size="sm" onClick={detailApi.reload}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="workspace-detail">
      <div>
        <Link
          href="/settings/workspaces"
          className="inline-flex items-center gap-1.5 rounded-field text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> All workspaces
        </Link>
      </div>

      <PageHeader
        eyebrow={detail.workspace.organizationName}
        title={detail.workspace.name}
        description="Rename the workspace, control who can work in it and manage their workspace-level roles."
        actions={
          <>
            {detail.workspace.isDefault ? <Badge tone="primary">Default workspace</Badge> : null}
            <Badge tone="neutral">Your role: {ROLE_LABELS[detail.role] ?? detail.role}</Badge>
          </>
        }
      />

      {detail.workspace.id === context.activeWorkspaceId ? (
        <div className="flex items-start gap-2.5 rounded-card border border-info/25 bg-info-soft px-4 py-3 text-[13px] leading-relaxed text-info-foreground">
          <FolderKanban className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This is your active workspace. You can switch workspaces any time from the sidebar.
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Workspace details</CardTitle>
            <CardDescription>
              {canManage
                ? 'Shown to everyone in the workspace and used to identify it in the switcher.'
                : `Only workspace administrators can edit these details. You are signed in as ${ROLE_LABELS[detail.role] ?? detail.role}.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="space-y-4" noValidate>
              {editError ? <FormAlert>{editError}</FormAlert> : null}
              <Field label="Workspace name" htmlFor="ws-name" required error={errors.name?.message}>
                <Input id="ws-name" disabled={!canManage} maxLength={60} aria-invalid={errors.name ? true : undefined} {...register('name')} />
              </Field>
              <Field label="Description" htmlFor="ws-description" error={errors.description?.message} hint="Optional. Up to 200 characters.">
                <Textarea id="ws-description" disabled={!canManage} maxLength={200} aria-invalid={errors.description ? true : undefined} {...register('description')} />
              </Field>
              <Field label="Workspace slug" htmlFor="ws-slug" hint="Set automatically from the name when the workspace is created.">
                <Input id="ws-slug" value={detail.workspace.slug} readOnly disabled className="font-mono" />
              </Field>
              {canManage ? (
                <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                  <Button type="submit" loading={isSubmitting} disabled={!isDirty} data-testid="workspace-save">
                    Save changes
                  </Button>
                  {isDirty ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => reset({ name: detail.workspace.name, description: detail.workspace.description ?? '' })}
                    >
                      Discard
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Workspace members</CardTitle>
              <CardDescription>
                {detail.members.length} member{detail.members.length === 1 ? '' : 's'} with explicit access. Organization owners and
                administrators always have full access.
              </CardDescription>
            </div>
            <Button variant="ghost" size="iconSm" onClick={detailApi.reload} aria-label="Refresh workspace" loading={detailApi.loading}>
              {!detailApi.loading ? <RefreshCw aria-hidden="true" /> : null}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {detail.members.length === 0 ? (
              <EmptyState
                compact
                icon={Users}
                title="No explicit members yet"
                description="Organization owners and administrators can already open this workspace. Add specific members below to give them access."
              />
            ) : (
              <ul className="divide-y divide-border">
                {detail.members.map((member) => {
                  const isSelf = member.userId === context.user.id;
                  return (
                    <li key={member.id} className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={member.user.name} src={member.user.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                            {member.user.name}
                            {isSelf ? <Badge tone="neutral">You</Badge> : null}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{member.user.email}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {canManage ? (
                          <>
                            <Select
                              aria-label={`Workspace role for ${member.user.name}`}
                              value={member.role}
                              disabled={memberBusyId === member.id}
                              onChange={(event) => void changeMemberRole(member.id, event.target.value)}
                              className="h-9 w-[132px] text-[13px]"
                            >
                              {WORKSPACE_ROLES.map((role) => (
                                <option key={role} value={role}>
                                  {ROLE_LABELS[role]}
                                </option>
                              ))}
                            </Select>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={memberBusyId === member.id}
                              onClick={() => void removeMember(member.id, member.user.name)}
                              aria-label={`Remove ${member.user.name} from this workspace`}
                              className="text-muted-foreground hover:bg-error-soft hover:text-error-foreground"
                            >
                              Remove
                            </Button>
                          </>
                        ) : (
                          <Badge tone="neutral">{ROLE_LABELS[member.role] ?? member.role}</Badge>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {canManage ? (
              <form onSubmit={addMember} className="space-y-3 rounded-card border border-border bg-background p-4" noValidate>
                <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <UserPlus className="size-4 text-primary" aria-hidden="true" />
                  Add a member
                </p>
                {addError ? <FormAlert>{addError}</FormAlert> : null}
                {orgMembersApi.loading && addableMembers.length === 0 ? (
                  <div className="skeleton h-10 rounded-field" aria-hidden="true" />
                ) : addableMembers.length === 0 ? (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    Every member of the organization already has explicit access to this workspace. Invite new people from the{' '}
                    <Link href="/team" className="font-semibold text-primary hover:underline">
                      Team page
                    </Link>
                    .
                  </p>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Organization member" htmlFor="ws-add-member">
                        <Select
                          id="ws-add-member"
                          value={selectedAddUser}
                          onChange={(event) => setAddUserId(event.target.value)}
                          data-testid="ws-add-member"
                        >
                          {addableMembers.map((member) => (
                            <option key={member.userId} value={member.userId}>
                              {member.user.name} · {ROLE_LABELS[member.role] ?? member.role}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Workspace role" htmlFor="ws-add-role" hint={ROLE_DESCRIPTIONS[addRole]}>
                        <Select id="ws-add-role" value={addRole} onChange={(event) => setAddRole(event.target.value)}>
                          {WORKSPACE_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>
                    <Button type="submit" variant="secondary" loading={adding} data-testid="ws-add-submit">
                      Grant workspace access
                    </Button>
                  </>
                )}
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {canDelete ? (
        <Card className="border-error/30">
          <CardHeader>
            <CardTitle className="text-error-foreground">Danger zone</CardTitle>
            <CardDescription>
              Deleting a workspace is permanent. A workspace that still contains websites cannot be deleted, and an
              organization must always keep at least one workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
              <Building2 className="mt-0.5 size-4 shrink-0 text-error-foreground" aria-hidden="true" />
              Members lose access to <span className="font-semibold text-foreground">{detail.workspace.name}</span> immediately.
            </div>
            <Button
              variant="destructive"
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              onClick={() => {
                setDeleteConfirm('');
                setDeleteOpen(true);
              }}
              data-testid="delete-workspace"
            >
              <Trash2 aria-hidden="true" />
              Delete workspace
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteOpen(open);
        }}
        title={`Delete ${workspaceName}?`}
        description={
          <>
            This cannot be undone. Type <span className="font-semibold text-foreground">{workspaceName}</span> to confirm.
          </>
        }
        confirmLabel="Delete workspace"
        loading={deleting}
        confirmDisabled={deleteConfirm.trim().toLowerCase() !== workspaceName.trim().toLowerCase()}
        onConfirm={deleteWorkspace}
      >
        <Field label="Workspace name" htmlFor="delete-workspace-confirm" required>
          <Input
            id="delete-workspace-confirm"
            value={deleteConfirm}
            onChange={(event) => setDeleteConfirm(event.target.value)}
            placeholder={workspaceName}
            autoComplete="off"
            data-testid="delete-workspace-confirm"
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
