'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Clock,
  Crown,
  MailPlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/components/app/session-provider';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, FormAlert } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { apiFetch, errorMessage } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/constants';
import { formatDate, formatDateTime, timeAgo } from '@/lib/utils';

interface MemberRow {
  id: string;
  userId: string;
  role: string;
  joinedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    lastLoginAt: string | null;
    status: string;
    twoFactorEnabled: boolean;
  };
}

interface InvitationRow {
  id: string;
  email: string;
  role: string;
  workspaceName: string | null;
  invitedByName: string;
  expiresAt: string;
  expired: boolean;
  createdAt: string;
}

interface WorkspaceRow {
  id: string;
  name: string;
}

const ASSIGNABLE_ROLES = ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as const;

function roleOptions(actorRole: string): readonly string[] {
  return actorRole === 'OWNER' ? ASSIGNABLE_ROLES : ASSIGNABLE_ROLES.filter((role) => role !== 'ADMIN');
}

export function TeamView() {
  const { context, can, role } = useSession();
  const router = useRouter();
  const orgId = context.activeOrganizationId;

  const membersApi = useApi<{ members: MemberRow[] }>(orgId ? `/api/organizations/${orgId}/members` : null);
  const invitationsApi = useApi<{ invitations: InvitationRow[] }>(
    orgId && can('member:read') ? `/api/organizations/${orgId}/invitations` : null,
  );
  const workspacesApi = useApi<{ workspaces: WorkspaceRow[] }>(
    orgId && can('member:invite') && can('workspace:read') ? `/api/organizations/${orgId}/workspaces` : null,
  );

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<string>('EDITOR');
  const [inviteWorkspace, setInviteWorkspace] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  // Row-level busy state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MemberRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<InvitationRow | null>(null);
  const [transferTarget, setTransferTarget] = useState<MemberRow | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);

  const members = membersApi.data?.members ?? [];
  const invitations = invitationsApi.data?.invitations ?? [];
  const workspaces = workspacesApi.data?.workspaces ?? [];

  const canInvite = can('member:invite');
  const canUpdateRole = can('member:update_role');
  const canRemove = can('member:remove');
  const canTransfer = can('org:transfer_ownership');
  const selectableRoles = roleOptions(role);
  const effectiveInviteRole = selectableRoles.includes(inviteRole) ? inviteRole : 'EDITOR';
  const pendingSeats = invitations.filter((invitation) => !invitation.expired).length;

  async function submitInvite(event: React.FormEvent) {
    event.preventDefault();
    if (!orgId || inviting) return;
    setInviteError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())) {
      setInviteError('Enter a valid email address.');
      return;
    }
    setInviting(true);
    try {
      const result = await apiFetch<{ message: string }>(`/api/organizations/${orgId}/invitations`, {
        method: 'POST',
        body: {
          email: inviteEmail.trim(),
          role: effectiveInviteRole,
          ...(inviteWorkspace ? { workspaceId: inviteWorkspace } : {}),
        },
      });
      toast.success(result.message);
      setInviteEmail('');
      setInviteWorkspace('');
      invitationsApi.reload();
    } catch (error) {
      setInviteError(errorMessage(error, 'We could not send the invitation.'));
    } finally {
      setInviting(false);
    }
  }

  async function changeRole(member: MemberRow, nextRole: string) {
    if (!orgId || busyId) return;
    setBusyId(member.id);
    try {
      await apiFetch(`/api/organizations/${orgId}/members/${member.id}`, { method: 'PATCH', body: { role: nextRole } });
      toast.success(`${member.user.name} is now ${ROLE_LABELS[nextRole] ?? nextRole}.`);
      membersApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemove() {
    if (!orgId || !removeTarget) return;
    setDialogBusy(true);
    try {
      await apiFetch(`/api/organizations/${orgId}/members/${removeTarget.id}`, { method: 'DELETE' });
      toast.success(`${removeTarget.user.name} was removed from the organization.`);
      setRemoveTarget(null);
      membersApi.reload();
      invitationsApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDialogBusy(false);
    }
  }

  async function confirmCancelInvitation() {
    if (!orgId || !cancelTarget) return;
    setDialogBusy(true);
    try {
      await apiFetch(`/api/organizations/${orgId}/invitations/${cancelTarget.id}`, { method: 'DELETE' });
      toast.success('Invitation cancelled. Its link no longer works.');
      setCancelTarget(null);
      invitationsApi.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDialogBusy(false);
    }
  }

  async function confirmTransfer() {
    if (!orgId || !transferTarget) return;
    setDialogBusy(true);
    try {
      const result = await apiFetch<{ message: string }>(`/api/organizations/${orgId}/transfer-ownership`, {
        method: 'POST',
        body: { userId: transferTarget.userId },
      });
      toast.success(result.message);
      setTransferTarget(null);
      membersApi.reload();
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDialogBusy(false);
    }
  }

  function canManageMember(member: MemberRow): boolean {
    if (member.role === 'OWNER' || member.userId === context.user.id) return false;
    if (role === 'ADMIN' && member.role === 'ADMIN') return false;
    return true;
  }

  return (
    <div className="space-y-6" data-testid="team-page">
      <PageHeader
        title="Team"
        description="Manage who can access this organization, what they can do and who has been invited. Role changes are enforced on the server."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {/* Members */}
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {members.length} member{members.length === 1 ? '' : 's'}
                  {pendingSeats > 0 ? ` · ${pendingSeats} pending invitation${pendingSeats === 1 ? '' : 's'}` : ''}
                </CardDescription>
              </div>
              <Button variant="ghost" size="iconSm" onClick={membersApi.reload} aria-label="Refresh members" loading={membersApi.loading && members.length > 0}>
                {!(membersApi.loading && members.length > 0) ? <RefreshCw aria-hidden="true" /> : null}
              </Button>
            </CardHeader>
            <CardContent>
              {membersApi.loading && members.length === 0 ? (
                <div className="space-y-3" aria-hidden="true">
                  {[0, 1, 2].map((index) => (
                    <div key={index} className="skeleton h-16 rounded-card" />
                  ))}
                </div>
              ) : membersApi.error ? (
                <EmptyState
                  icon={RefreshCw}
                  title="We couldn't load the team"
                  description={membersApi.error}
                  action={
                    <Button variant="secondary" size="sm" onClick={membersApi.reload}>
                      Try again
                    </Button>
                  }
                />
              ) : members.length === 0 ? (
                <EmptyState icon={Users} title="No members yet" description="Invite teammates to collaborate on this organization." />
              ) : (
                <ul className="divide-y divide-border">
                  {members.map((member) => {
                    const manageable = canManageMember(member);
                    const isSelf = member.userId === context.user.id;
                    return (
                      <li key={member.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center" data-testid={`member-row-${member.user.email}`}>
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <Avatar name={member.user.name} src={member.user.avatarUrl} size="md" />
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                              <span className="truncate">{member.user.name}</span>
                              {isSelf ? <Badge tone="neutral">You</Badge> : null}
                              {member.role === 'OWNER' ? (
                                <Badge tone="primary">
                                  <Crown className="size-3" aria-hidden="true" /> Owner
                                </Badge>
                              ) : null}
                              {member.user.status === 'SUSPENDED' ? <Badge tone="error">Suspended</Badge> : null}
                            </p>
                            <p className="truncate text-[13px] text-muted-foreground">{member.user.email}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-subtle-foreground">
                              <span>Joined {formatDate(member.joinedAt)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{member.user.lastLoginAt ? `Last seen ${timeAgo(member.user.lastLoginAt)}` : 'Never signed in'}</span>
                              {member.user.twoFactorEnabled ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 text-success-foreground">
                                    <ShieldCheck className="size-3" aria-hidden="true" /> 2FA
                                  </span>
                                </>
                              ) : null}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          {canUpdateRole && manageable ? (
                            <Select
                              aria-label={`Role for ${member.user.name}`}
                              value={member.role}
                              disabled={busyId === member.id}
                              onChange={(event) => void changeRole(member, event.target.value)}
                              className="h-9 w-[150px] text-[13px]"
                              data-testid={`role-select-${member.user.email}`}
                            >
                              {selectableRoles.map((option) => (
                                <option key={option} value={option}>
                                  {ROLE_LABELS[option]}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <Badge tone="neutral">{ROLE_LABELS[member.role] ?? member.role}</Badge>
                          )}

                          {canTransfer && member.role !== 'OWNER' && !isSelf ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setTransferTarget(member)}
                              title="Transfer organization ownership to this member"
                            >
                              <Crown aria-hidden="true" />
                              <span className="hidden xl:inline">Make owner</span>
                            </Button>
                          ) : null}

                          {canRemove && manageable ? (
                            <Button
                              variant="ghost"
                              size="iconSm"
                              onClick={() => setRemoveTarget(member)}
                              aria-label={`Remove ${member.user.name} from the organization`}
                              className="text-muted-foreground hover:bg-error-soft hover:text-error-foreground"
                            >
                              <UserMinus aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Pending invitations */}
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Pending invitations</CardTitle>
                <CardDescription>Invitations expire after 7 days. Only one pending invitation per email is kept.</CardDescription>
              </div>
              <Badge tone={invitations.length > 0 ? 'warning' : 'neutral'}>{invitations.length} pending</Badge>
            </CardHeader>
            <CardContent>
              {invitationsApi.loading && invitations.length === 0 ? (
                <div className="skeleton h-20 rounded-card" aria-hidden="true" />
              ) : invitations.length === 0 ? (
                <EmptyState
                  compact
                  icon={MailPlus}
                  title="No pending invitations"
                  description="Invitations you send will appear here until they are accepted, cancelled or expire."
                />
              ) : (
                <ul className="divide-y divide-border">
                  {invitations.map((invitation) => (
                    <li key={invitation.id} className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{invitation.email}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                          <Badge tone={invitation.role === 'ADMIN' ? 'primary' : 'neutral'}>{ROLE_LABELS[invitation.role] ?? invitation.role}</Badge>
                          {invitation.workspaceName ? <span>Workspace: {invitation.workspaceName}</span> : <span>All-organization access</span>}
                          <span aria-hidden="true">·</span>
                          <span>Invited by {invitation.invitedByName}</span>
                        </p>
                        <p className="mt-1 flex items-center gap-1 text-xs text-subtle-foreground">
                          <Clock className="size-3" aria-hidden="true" />
                          {invitation.expired ? 'Expired ' : 'Expires '}
                          {formatDateTime(invitation.expiresAt)}
                        </p>
                      </div>
                      {canInvite ? (
                        <Button variant="secondary" size="sm" onClick={() => setCancelTarget(invitation)} className="self-start sm:self-auto">
                          <Trash2 aria-hidden="true" />
                          Cancel
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Invite form */}
        <div className="space-y-6">
          {canInvite ? (
            <Card>
              <CardHeader>
                <CardTitle>Invite a teammate</CardTitle>
                <CardDescription>
                  We&apos;ll email them a secure link to join. Administrators can only be invited by the organization owner.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={submitInvite} className="space-y-4" noValidate>
                  {inviteError ? <FormAlert>{inviteError}</FormAlert> : null}
                  <Field label="Email address" htmlFor="invite-email" required>
                    <Input
                      id="invite-email"
                      type="email"
                      autoComplete="off"
                      placeholder="teammate@company.com"
                      value={inviteEmail}
                      onChange={(event) => setInviteEmail(event.target.value)}
                    />
                  </Field>
                  <Field label="Organization role" htmlFor="invite-role" required hint={ROLE_DESCRIPTIONS[effectiveInviteRole]}>
                    <Select
                      id="invite-role"
                      value={effectiveInviteRole}
                      onChange={(event) => setInviteRole(event.target.value)}
                    >
                      {selectableRoles.map((option) => (
                        <option key={option} value={option}>
                          {ROLE_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label="Workspace access"
                    htmlFor="invite-workspace"
                    hint="Optional. Choose the workspace they should work in. They receive a workspace role that matches their organization role."
                  >
                    <Select
                      id="invite-workspace"
                      value={inviteWorkspace}
                      onChange={(event) => setInviteWorkspace(event.target.value)}
                    >
                      <option value="">No specific workspace</option>
                      {workspaces.map((workspace) => (
                        <option key={workspace.id} value={workspace.id}>
                          {workspace.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Button type="submit" className="w-full" loading={inviting} data-testid="invite-submit">
                    <UserPlus aria-hidden="true" />
                    Send invitation
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Invitations</CardTitle>
                <CardDescription>
                  Your role ({ROLE_LABELS[role] ?? role}) can view the team but cannot invite or manage members. Ask an
                  administrator if someone needs to be added.
                </CardDescription>
              </CardHeader>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Roles at a glance</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-3">
                {(['OWNER', ...ASSIGNABLE_ROLES.slice(role === 'OWNER' ? 0 : 1)] as string[]).map((roleKey) => (
                  <div key={roleKey}>
                    <dt className="text-[13px] font-semibold text-foreground">{ROLE_LABELS[roleKey]}</dt>
                    <dd className="text-xs leading-relaxed text-muted-foreground">{ROLE_DESCRIPTIONS[roleKey]}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
        title={`Remove ${removeTarget?.user.name ?? 'this member'}?`}
        description={`${removeTarget?.user.email ?? 'They'} will immediately lose access to this organization and all of its workspaces. Pending work assigned to them is not deleted.`}
        confirmLabel="Remove member"
        loading={dialogBusy}
        onConfirm={confirmRemove}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
        title="Cancel this invitation?"
        description={`The invitation link sent to ${cancelTarget?.email ?? 'this person'} will stop working immediately. You can always send a new invitation later.`}
        confirmLabel="Cancel invitation"
        cancelLabel="Keep invitation"
        loading={dialogBusy}
        onConfirm={confirmCancelInvitation}
      />

      <ConfirmDialog
        open={Boolean(transferTarget)}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
        title={`Make ${transferTarget?.user.name ?? 'this member'} the owner?`}
        description={
          <>
            Ownership moves immediately: {transferTarget?.user.name ?? 'They'} will control billing, deletion and
            ownership transfer for <span className="font-semibold text-foreground">{context.activeOrganization?.name}</span>.
            You will become an administrator and cannot undo this yourself.
          </>
        }
        confirmLabel="Transfer ownership"
        cancelLabel="Cancel"
        loading={dialogBusy}
        onConfirm={confirmTransfer}
      />
    </div>
  );
}
