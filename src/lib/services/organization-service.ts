import type { OrgRole, Prisma, WorkspaceRole } from '@prisma/client';
import { recordAudit } from '../audit';
import { INVITATION_TTL_SECONDS, ROLE_LABELS } from '../constants';
import { randomToken, sha256 } from '../crypto';
import { db } from '../db';
import { invitationAcceptedTemplate, invitationTemplate } from '../email/templates';
import { Errors } from '../errors';
import { sendTransactionalEmail } from '../mailer';
import { createNotification } from '../notifications';
import { assertWithinPlanLimit, getOrgBilling } from '../plans';
import { slugify, uniqueSlug } from '../slug';
import { requireOrgAccess, requireWorkspaceAccess } from '../tenancy/access';
import { workspaceRoleForOrgRole } from '../tenancy/permissions';
import { absoluteUrl } from '../utils';
import type {
  CreateInvitationInput,
  CreateOrganizationInput,
  CreateWorkspaceInput,
  UpdateOrganizationInput,
  UpdateWorkspaceInput,
} from '../validation/organization';
import type { ServiceActor, ServiceMeta } from './types';

function auditActor(actor: ServiceActor, meta: ServiceMeta) {
  return { actorId: actor.id, actorEmail: actor.email, ipAddress: meta.ip ?? null, userAgent: meta.userAgent ?? null };
}

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------

export async function createOrganization(actor: ServiceActor, input: CreateOrganizationInput, meta: ServiceMeta) {
  const orgSlug = await uniqueSlug(
    input.name,
    async (candidate) => (await db.organization.findUnique({ where: { slug: candidate }, select: { id: true } })) !== null,
    'org',
  );

  const freePlan = await db.plan.findUnique({ where: { slug: 'free' } });
  const workspaceName = (input.workspaceName ?? 'Default').trim() || 'Default';
  const workspaceSlug = slugify(workspaceName) || 'default';

  const { organization, workspace } = await db.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: input.name,
        slug: orgSlug,
        ownerId: actor.id,
        members: { create: { userId: actor.id, role: 'OWNER' } },
      },
    });

    if (freePlan) {
      const periodEnd = new Date();
      periodEnd.setFullYear(periodEnd.getFullYear() + 10);
      await tx.subscription.create({
        data: {
          organizationId: organization.id,
          planId: freePlan.id,
          status: 'ACTIVE',
          interval: 'MONTHLY',
          currentPeriodEnd: periodEnd,
          provider: 'internal',
        },
      });
    }

    const workspace = await tx.workspace.create({
      data: {
        organizationId: organization.id,
        name: workspaceName,
        slug: workspaceSlug,
        isDefault: true,
        members: { create: { userId: actor.id, role: 'ADMIN' } },
      },
    });

    return { organization, workspace };
  });

  await recordAudit({ organizationId: organization.id, action: 'organization.created', targetType: 'organization', targetId: organization.id, metadata: { name: organization.name }, ...auditActor(actor, meta) });
  await recordAudit({ organizationId: organization.id, action: 'workspace.created', targetType: 'workspace', targetId: workspace.id, metadata: { name: workspace.name }, ...auditActor(actor, meta) });

  return { organization, workspace };
}

export async function updateOrganization(actor: ServiceActor, organizationId: string, input: UpdateOrganizationInput, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'org:update');
  const data: Prisma.OrganizationUpdateInput = {};

  if (input.name !== undefined && input.name !== access.organization.name) data.name = input.name;
  if (input.slug !== undefined && input.slug !== access.organization.slug) {
    const taken = await db.organization.findUnique({ where: { slug: input.slug }, select: { id: true } });
    if (taken && taken.id !== organizationId) {
      throw Errors.validation([{ path: 'slug', message: 'That URL slug is already taken. Choose another one.' }]);
    }
    data.slug = input.slug;
  }

  if (Object.keys(data).length === 0) return access.organization;

  const updated = await db.organization.update({ where: { id: organizationId }, data });
  await recordAudit({ organizationId, action: 'organization.updated', targetType: 'organization', targetId: organizationId, metadata: { fields: Object.keys(data) }, ...auditActor(actor, meta) });
  return updated;
}

export async function deleteOrganization(actor: ServiceActor, organizationId: string, confirmation: string, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'org:delete');
  if (confirmation.trim().toLowerCase() !== access.organization.name.trim().toLowerCase()) {
    throw Errors.validation([{ path: 'confirmation', message: 'Type the organization name exactly to confirm deletion.' }]);
  }
  await db.organization.update({ where: { id: organizationId }, data: { deletedAt: new Date() } });
  await recordAudit({ organizationId, action: 'organization.deleted', targetType: 'organization', targetId: organizationId, metadata: { name: access.organization.name }, ...auditActor(actor, meta) });
}

export async function transferOwnership(actor: ServiceActor, organizationId: string, newOwnerUserId: string, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'org:transfer_ownership');
  if (newOwnerUserId === actor.id) {
    throw Errors.badRequest('You already own this organization.', 'ALREADY_OWNER');
  }
  const target = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: newOwnerUserId } },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!target) throw Errors.notFound('Member');

  await db.$transaction([
    db.organizationMember.update({ where: { id: access.member.id }, data: { role: 'ADMIN' } }),
    db.organizationMember.update({ where: { id: target.id }, data: { role: 'OWNER' } }),
    db.organization.update({ where: { id: organizationId }, data: { ownerId: newOwnerUserId } }),
  ]);

  await recordAudit({ organizationId, action: 'organization.ownership_transferred', targetType: 'organization', targetId: organizationId, metadata: { from: actor.id, to: newOwnerUserId }, ...auditActor(actor, meta) });
  await createNotification({
    userId: newOwnerUserId,
    organizationId,
    category: 'team',
    type: 'team.ownership_received',
    title: `You are now the owner of ${access.organization.name}`,
    body: `${actor.name} transferred ownership of ${access.organization.name} to you. You now control billing, deletion and ownership transfer.`,
    link: '/settings/organization',
    email: { to: target.user.email },
  }).catch((error) => console.error('[notifications] ownership transfer', error));

  return { newOwnerId: newOwnerUserId };
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export async function listOrganizationMembers(actor: ServiceActor, organizationId: string) {
  await requireOrgAccess(actor.id, organizationId, 'member:read');
  const members = await db.organizationMember.findMany({
    where: { organizationId },
    include: {
      user: { select: { id: true, name: true, email: true, avatarUrl: true, lastLoginAt: true, status: true, twoFactor: { select: { confirmedAt: true } } } },
    },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
  });
  return members.map((member) => ({
    id: member.id,
    userId: member.userId,
    role: member.role,
    joinedAt: member.joinedAt.toISOString(),
    user: {
      id: member.user.id,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
      lastLoginAt: member.user.lastLoginAt?.toISOString() ?? null,
      status: member.user.status,
      twoFactorEnabled: member.user.twoFactor?.confirmedAt != null,
    },
  }));
}

export async function updateMemberRole(actor: ServiceActor, organizationId: string, memberId: string, role: OrgRole, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'member:update_role');
  const target = await db.organizationMember.findUnique({
    where: { id: memberId },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!target || target.organizationId !== organizationId) throw Errors.notFound('Member');
  if (target.role === 'OWNER') {
    throw Errors.forbidden('The owner’s role can only be changed by transferring ownership.');
  }
  if (target.userId === actor.id) {
    throw Errors.badRequest('You cannot change your own role.', 'SELF_ROLE_CHANGE');
  }
  if (access.role === 'ADMIN' && (target.role === 'ADMIN' || role === 'ADMIN')) {
    throw Errors.forbidden('Only the organization owner can change administrator roles.');
  }
  if (target.role === role) return { id: target.id, role };

  await db.organizationMember.update({ where: { id: target.id }, data: { role } });
  await recordAudit({ organizationId, action: 'member.role_changed', targetType: 'user', targetId: target.userId, metadata: { from: target.role, to: role }, ...auditActor(actor, meta) });
  await createNotification({
    userId: target.userId,
    organizationId,
    category: 'team',
    type: 'team.role_changed',
    title: `Your role was changed to ${ROLE_LABELS[role]}`,
    body: `${actor.name} changed your role in ${access.organization.name} from ${ROLE_LABELS[target.role]} to ${ROLE_LABELS[role]}.`,
    link: '/dashboard',
    email: { to: target.user.email },
  }).catch((error) => console.error('[notifications] role change', error));

  return { id: target.id, role };
}

export async function removeMember(actor: ServiceActor, organizationId: string, memberId: string, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'member:remove');
  const target = await db.organizationMember.findUnique({
    where: { id: memberId },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!target || target.organizationId !== organizationId) throw Errors.notFound('Member');
  if (target.role === 'OWNER') throw Errors.badRequest('The owner cannot be removed. Transfer ownership first.', 'OWNER_CANNOT_BE_REMOVED');
  if (target.userId === actor.id) throw Errors.badRequest('Use “Leave organization” to remove yourself.', 'SELF_REMOVAL');
  if (access.role === 'ADMIN' && target.role === 'ADMIN') {
    throw Errors.forbidden('Only the organization owner can remove administrators.');
  }

  await db.$transaction([
    db.organizationMember.delete({ where: { id: target.id } }),
    db.workspaceMember.deleteMany({ where: { userId: target.userId, workspace: { organizationId } } }),
  ]);

  await recordAudit({ organizationId, action: 'member.removed', targetType: 'user', targetId: target.userId, metadata: { role: target.role }, ...auditActor(actor, meta) });
  await createNotification({
    userId: target.userId,
    category: 'team',
    type: 'team.member_removed',
    title: `You were removed from ${access.organization.name}`,
    body: `${actor.name} removed you from ${access.organization.name}. You no longer have access to its websites and data.`,
    email: { to: target.user.email },
  }).catch((error) => console.error('[notifications] member removed', error));
}

export async function leaveOrganization(actor: ServiceActor, organizationId: string, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'org:read');
  if (access.role === 'OWNER') {
    throw Errors.ownershipRequired('You own this organization. Transfer ownership before leaving.');
  }

  await db.$transaction([
    db.organizationMember.delete({ where: { id: access.member.id } }),
    db.workspaceMember.deleteMany({ where: { userId: actor.id, workspace: { organizationId } } }),
  ]);

  await recordAudit({ organizationId, action: 'member.left', targetType: 'user', targetId: actor.id, ...auditActor(actor, meta) });
  await createNotification({
    userId: access.organization.ownerId,
    organizationId,
    category: 'team',
    type: 'team.member_left',
    title: `${actor.name} left ${access.organization.name}`,
    body: `${actor.name} (${actor.email}) left the organization.`,
    link: '/team',
  }).catch((error) => console.error('[notifications] member left', error));
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

export async function createInvitation(actor: ServiceActor, organizationId: string, input: CreateInvitationInput, meta: ServiceMeta) {
  const access = await requireOrgAccess(actor.id, organizationId, 'member:invite');

  if (input.role === 'ADMIN' && access.role !== 'OWNER') {
    throw Errors.forbidden('Only the organization owner can invite administrators.');
  }

  let workspaceName: string | null = null;
  if (input.workspaceId) {
    const workspace = await db.workspace.findFirst({ where: { id: input.workspaceId, organizationId, deletedAt: null } });
    if (!workspace) throw Errors.notFound('Workspace');
    workspaceName = workspace.name;
  }

  const existingUser = await db.user.findUnique({ where: { email: input.email }, select: { id: true, email: true, name: true } });
  if (existingUser) {
    const alreadyMember = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: existingUser.id } },
    });
    if (alreadyMember) throw Errors.conflict('That person is already a member of this organization.', 'ALREADY_MEMBER');
  }

  // Seat limits count active members plus pending invitations. Re-inviting an
  // email that already has a pending invitation replaces that invitation, so it
  // must not be counted twice against the limit.
  const billing = await getOrgBilling(organizationId);
  const pendingCount = await db.invitation.count({
    where: { organizationId, status: 'PENDING', expiresAt: { gt: new Date() }, email: { not: input.email } },
  });
  const maxMembers = billing.limits.maxMembers;
  if (maxMembers !== -1 && billing.usage.members + pendingCount + 1 > maxMembers) {
    throw Errors.planLimit(
      `Your ${billing.plan.name} plan allows up to ${maxMembers} member${maxMembers === 1 ? '' : 's'}. Upgrade your plan or cancel a pending invitation to invite more people.`,
    );
  }

  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_SECONDS * 1000);

  const invitation = await db.$transaction(async (tx) => {
    await tx.invitation.updateMany({
      where: { organizationId, email: input.email, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    return tx.invitation.create({
      data: {
        organizationId,
        workspaceId: input.workspaceId ?? null,
        workspaceRole: input.workspaceId ? (input.workspaceRole ?? workspaceRoleForOrgRole(input.role)) : null,
        invitedById: actor.id,
        email: input.email,
        role: input.role,
        tokenHash: sha256(token),
        expiresAt,
      },
    });
  });

  const url = absoluteUrl(`/accept-invitation?token=${encodeURIComponent(token)}`);
  const rendered = invitationTemplate({
    inviterName: actor.name,
    organizationName: access.organization.name,
    roleLabel: ROLE_LABELS[input.role] ?? input.role,
    workspaceName,
    url,
    existingUser: Boolean(existingUser),
  });
  await sendTransactionalEmail({ to: input.email, subject: rendered.subject, html: rendered.html, text: rendered.text, template: 'invitation' }).catch((error) => {
    console.error('[invitations] Failed to queue invitation email', error);
  });

  if (existingUser) {
    await createNotification({
      userId: existingUser.id,
      organizationId,
      category: 'team',
      type: 'team.invitation_received',
      title: `You're invited to ${access.organization.name}`,
      body: `${actor.name} invited you to join as ${ROLE_LABELS[input.role] ?? input.role}. Accept the invitation to get access.`,
      link: `/accept-invitation?token=${encodeURIComponent(token)}`,
    }).catch((error) => console.error('[notifications] invitation received', error));
  }

  await recordAudit({ organizationId, action: 'invitation.created', targetType: 'invitation', targetId: invitation.id, metadata: { email: input.email, role: input.role, workspaceId: input.workspaceId ?? null }, ...auditActor(actor, meta) });

  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    workspaceId: invitation.workspaceId,
    workspaceName,
    expiresAt: invitation.expiresAt.toISOString(),
    createdAt: invitation.createdAt.toISOString(),
  };
}

export async function listInvitations(actor: ServiceActor, organizationId: string) {
  await requireOrgAccess(actor.id, organizationId, 'member:read');
  const invitations = await db.invitation.findMany({
    where: { organizationId, status: 'PENDING' },
    include: { invitedBy: { select: { name: true, email: true } }, workspace: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return invitations.map((invitation) => ({
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    workspaceId: invitation.workspaceId,
    workspaceName: invitation.workspace?.name ?? null,
    invitedByName: invitation.invitedBy.name,
    expiresAt: invitation.expiresAt.toISOString(),
    expired: invitation.expiresAt.getTime() <= Date.now(),
    createdAt: invitation.createdAt.toISOString(),
  }));
}

export async function cancelInvitation(actor: ServiceActor, organizationId: string, invitationId: string, meta: ServiceMeta) {
  await requireOrgAccess(actor.id, organizationId, 'member:invite');
  const invitation = await db.invitation.findUnique({ where: { id: invitationId } });
  if (!invitation || invitation.organizationId !== organizationId) throw Errors.notFound('Invitation');
  if (invitation.status !== 'PENDING') throw Errors.conflict('Only pending invitations can be cancelled.', 'INVITATION_NOT_PENDING');

  await db.invitation.update({ where: { id: invitationId }, data: { status: 'CANCELLED' } });
  await recordAudit({ organizationId, action: 'invitation.cancelled', targetType: 'invitation', targetId: invitationId, metadata: { email: invitation.email }, ...auditActor(actor, meta) });
}

export async function previewInvitation(token: string) {
  const invitation = await db.invitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      organization: { select: { name: true, slug: true, deletedAt: true, status: true } },
      workspace: { select: { name: true } },
      invitedBy: { select: { name: true } },
    },
  });
  if (!invitation || invitation.organization.deletedAt) throw Errors.notFound('Invitation');
  if (invitation.status === 'ACCEPTED') throw Errors.invalidToken('This invitation has already been accepted. Please sign in to continue.');
  if (invitation.status === 'CANCELLED') throw Errors.invalidToken('This invitation was cancelled by the organization.');
  if (invitation.status === 'EXPIRED' || invitation.expiresAt.getTime() <= Date.now()) {
    if (invitation.status === 'PENDING') await db.invitation.update({ where: { id: invitation.id }, data: { status: 'EXPIRED' } });
    throw Errors.invalidToken('This invitation has expired. Ask the organization to send a new one.');
  }
  const existingUser = await db.user.findUnique({ where: { email: invitation.email }, select: { id: true } });
  return {
    organizationName: invitation.organization.name,
    inviterName: invitation.invitedBy.name,
    email: invitation.email,
    role: invitation.role,
    workspaceName: invitation.workspace?.name ?? null,
    expiresAt: invitation.expiresAt.toISOString(),
    existingUser: Boolean(existingUser),
  };
}

export async function acceptInvitation(actor: ServiceActor, token: string, meta: ServiceMeta) {
  const invitation = await db.invitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: { organization: true, workspace: true },
  });
  if (!invitation || invitation.organization.deletedAt) throw Errors.notFound('Invitation');
  if (invitation.status === 'ACCEPTED') throw Errors.conflict('This invitation has already been accepted.', 'INVITATION_USED');
  if (invitation.status !== 'PENDING') throw Errors.invalidToken('This invitation is no longer valid. Ask the organization to send a new one.');
  if (invitation.expiresAt.getTime() <= Date.now()) {
    await db.invitation.update({ where: { id: invitation.id }, data: { status: 'EXPIRED' } });
    throw Errors.invalidToken('This invitation has expired. Ask the organization to send a new one.');
  }
  if (invitation.organization.status !== 'ACTIVE') {
    throw Errors.forbidden('This organization has been suspended.');
  }
  if (actor.email.trim().toLowerCase() !== invitation.email.trim().toLowerCase()) {
    throw Errors.forbidden(`This invitation was sent to ${invitation.email}. Sign in with that email address to accept it.`);
  }

  const existing = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: invitation.organizationId, userId: actor.id } },
  });
  if (existing) {
    await db.invitation.update({ where: { id: invitation.id }, data: { status: 'ACCEPTED', acceptedAt: new Date(), acceptedById: actor.id } });
    return { organizationId: invitation.organizationId, workspaceId: invitation.workspaceId, alreadyMember: true };
  }

  await assertWithinPlanLimit(invitation.organizationId, 'members', 1);

  let workspaceId = invitation.workspaceId;
  if (workspaceId && invitation.workspace?.deletedAt) workspaceId = null;
  if (!workspaceId) {
    const fallback = await db.workspace.findFirst({
      where: { organizationId: invitation.organizationId, deletedAt: null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    workspaceId = fallback?.id ?? null;
  }
  const workspaceRole: WorkspaceRole = invitation.workspaceRole ?? workspaceRoleForOrgRole(invitation.role);

  await db.$transaction(async (tx) => {
    await tx.organizationMember.create({
      data: { organizationId: invitation.organizationId, userId: actor.id, role: invitation.role },
    });
    if (workspaceId) {
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId, userId: actor.id } },
        create: { workspaceId, userId: actor.id, role: workspaceRole },
        update: { role: workspaceRole },
      });
    }
    await tx.invitation.update({
      where: { id: invitation.id },
      data: { status: 'ACCEPTED', acceptedAt: new Date(), acceptedById: actor.id },
    });
  });

  await recordAudit({ organizationId: invitation.organizationId, action: 'invitation.accepted', targetType: 'user', targetId: actor.id, metadata: { email: invitation.email, role: invitation.role }, ...auditActor(actor, meta) });

  await createNotification({
    userId: invitation.invitedById,
    organizationId: invitation.organizationId,
    category: 'team',
    type: 'team.invitation_accepted',
    title: `${actor.name} accepted your invitation`,
    body: `${actor.name} (${actor.email}) joined ${invitation.organization.name} as ${ROLE_LABELS[invitation.role] ?? invitation.role}.`,
    link: '/team',
  }).catch((error) => console.error('[notifications] invitation accepted', error));

  const acceptedEmail = invitationAcceptedTemplate({
    inviteeName: actor.name,
    organizationName: invitation.organization.name,
    url: absoluteUrl('/team'),
  });
  await sendTransactionalEmail({ to: actor.email, subject: acceptedEmail.subject, html: acceptedEmail.html, text: acceptedEmail.text, template: 'invitation-accepted' }).catch(() => undefined);

  return { organizationId: invitation.organizationId, workspaceId, alreadyMember: false };
}

// ---------------------------------------------------------------------------
// Workspaces
// ---------------------------------------------------------------------------

export async function createWorkspace(actor: ServiceActor, organizationId: string, input: CreateWorkspaceInput, meta: ServiceMeta) {
  await requireOrgAccess(actor.id, organizationId, 'workspace:create');
  await assertWithinPlanLimit(organizationId, 'workspaces', 1);

  const slug = await uniqueSlug(
    input.name,
    async (candidate) =>
      (await db.workspace.findFirst({ where: { organizationId, slug: candidate, deletedAt: null }, select: { id: true } })) !== null,
    'workspace',
  );

  const workspace = await db.workspace.create({
    data: {
      organizationId,
      name: input.name,
      slug,
      description: input.description ?? null,
      members: { create: { userId: actor.id, role: 'ADMIN' } },
    },
  });

  await recordAudit({ organizationId, action: 'workspace.created', targetType: 'workspace', targetId: workspace.id, metadata: { name: workspace.name }, ...auditActor(actor, meta) });
  return workspace;
}

export async function listOrganizationWorkspaces(actor: ServiceActor, organizationId: string) {
  const access = await requireOrgAccess(actor.id, organizationId, 'workspace:read');
  const isAdmin = access.role === 'OWNER' || access.role === 'ADMIN';

  const workspaces = await db.workspace.findMany({
    where: {
      organizationId,
      deletedAt: null,
      ...(isAdmin ? {} : { members: { some: { userId: actor.id } } }),
    },
    include: {
      _count: { select: { members: true, websites: { where: { deletedAt: null } } } },
      members: { where: { userId: actor.id }, select: { role: true } },
    },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });

  return workspaces.map((workspace) => ({
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    description: workspace.description,
    isDefault: workspace.isDefault,
    memberCount: workspace._count.members,
    websiteCount: workspace._count.websites,
    createdAt: workspace.createdAt.toISOString(),
    role: (isAdmin ? 'ADMIN' : (workspace.members[0]?.role ?? 'VIEWER')) as WorkspaceRole,
  }));
}

export async function updateWorkspace(actor: ServiceActor, workspaceId: string, input: UpdateWorkspaceInput, meta: ServiceMeta) {
  const access = await requireWorkspaceAccess(actor.id, workspaceId, 'workspace:update');
  const data: Prisma.WorkspaceUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description;
  if (Object.keys(data).length === 0) return access.workspace;

  const updated = await db.workspace.update({ where: { id: workspaceId }, data });
  await recordAudit({ organizationId: access.organization.id, action: 'workspace.updated', targetType: 'workspace', targetId: workspaceId, metadata: { fields: Object.keys(data) }, ...auditActor(actor, meta) });
  return updated;
}

export async function deleteWorkspace(actor: ServiceActor, workspaceId: string, confirmation: string, meta: ServiceMeta) {
  const access = await requireWorkspaceAccess(actor.id, workspaceId, 'workspace:delete');
  const { workspace, organization } = access;

  if (confirmation.trim().toLowerCase() !== workspace.name.trim().toLowerCase()) {
    throw Errors.validation([{ path: 'confirmation', message: 'Type the workspace name exactly to confirm deletion.' }]);
  }

  const [remaining, websiteCount] = await Promise.all([
    db.workspace.count({ where: { organizationId: organization.id, deletedAt: null, id: { not: workspaceId } } }),
    db.website.count({ where: { workspaceId, deletedAt: null } }),
  ]);
  if (remaining === 0) {
    throw Errors.conflict('An organization must keep at least one workspace.', 'LAST_WORKSPACE');
  }
  if (websiteCount > 0) {
    throw Errors.conflict(
      `This workspace still contains ${websiteCount} website${websiteCount === 1 ? '' : 's'}. Move or delete them before deleting the workspace.`,
      'WORKSPACE_NOT_EMPTY',
    );
  }

  await db.$transaction(async (tx) => {
    await tx.workspace.update({ where: { id: workspaceId }, data: { deletedAt: new Date(), isDefault: false } });
    if (workspace.isDefault) {
      const next = await tx.workspace.findFirst({
        where: { organizationId: organization.id, deletedAt: null, id: { not: workspaceId } },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (next) await tx.workspace.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });

  await recordAudit({ organizationId: organization.id, action: 'workspace.deleted', targetType: 'workspace', targetId: workspaceId, metadata: { name: workspace.name }, ...auditActor(actor, meta) });
}

export async function listWorkspaceMembers(actor: ServiceActor, workspaceId: string) {
  await requireWorkspaceAccess(actor.id, workspaceId, 'workspace:read');
  const members = await db.workspaceMember.findMany({
    where: { workspaceId },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: { createdAt: 'asc' },
  });
  return members.map((member) => ({
    id: member.id,
    userId: member.userId,
    role: member.role,
    createdAt: member.createdAt.toISOString(),
    user: member.user,
    implicit: false,
  }));
}

export async function addWorkspaceMember(actor: ServiceActor, workspaceId: string, input: { userId: string; role: WorkspaceRole }, meta: ServiceMeta) {
  const access = await requireWorkspaceAccess(actor.id, workspaceId, 'workspace:update');
  const orgMember = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: access.organization.id, userId: input.userId } },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!orgMember) throw Errors.notFound('Organization member');

  const member = await db.workspaceMember.upsert({
    where: { workspaceId_userId: { workspaceId, userId: input.userId } },
    create: { workspaceId, userId: input.userId, role: input.role },
    update: { role: input.role },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
  });

  await recordAudit({ organizationId: access.organization.id, action: 'workspace.member_added', targetType: 'user', targetId: input.userId, metadata: { workspaceId, role: input.role }, ...auditActor(actor, meta) });
  await createNotification({
    userId: input.userId,
    organizationId: access.organization.id,
    category: 'team',
    type: 'team.workspace_access_granted',
    title: `You were added to ${access.workspace.name}`,
    body: `${actor.name} added you to the ${access.workspace.name} workspace as ${ROLE_LABELS[input.role]}.`,
    link: '/dashboard',
    email: { to: orgMember.user.email },
  }).catch((error) => console.error('[notifications] workspace member added', error));

  return { id: member.id, userId: member.userId, role: member.role, createdAt: member.createdAt.toISOString(), user: member.user, implicit: false };
}

export async function updateWorkspaceMember(actor: ServiceActor, workspaceId: string, memberId: string, role: WorkspaceRole, meta: ServiceMeta) {
  const access = await requireWorkspaceAccess(actor.id, workspaceId, 'workspace:update');
  const member = await db.workspaceMember.findUnique({ where: { id: memberId }, include: { user: { select: { email: true } } } });
  if (!member || member.workspaceId !== workspaceId) throw Errors.notFound('Workspace member');
  if (member.role === role) return { id: member.id, role };

  await db.workspaceMember.update({ where: { id: memberId }, data: { role } });
  await recordAudit({ organizationId: access.organization.id, action: 'workspace.member_role_changed', targetType: 'user', targetId: member.userId, metadata: { workspaceId, from: member.role, to: role }, ...auditActor(actor, meta) });
  await createNotification({
    userId: member.userId,
    organizationId: access.organization.id,
    category: 'team',
    type: 'team.workspace_role_changed',
    title: `Your role in ${access.workspace.name} changed`,
    body: `${actor.name} changed your workspace role from ${ROLE_LABELS[member.role]} to ${ROLE_LABELS[role]}.`,
    link: '/dashboard',
    email: { to: member.user.email },
  }).catch((error) => console.error('[notifications] workspace role changed', error));
  return { id: member.id, role };
}

export async function removeWorkspaceMember(actor: ServiceActor, workspaceId: string, memberId: string, meta: ServiceMeta) {
  const access = await requireWorkspaceAccess(actor.id, workspaceId, 'workspace:update');
  const member = await db.workspaceMember.findUnique({ where: { id: memberId }, include: { user: { select: { email: true } } } });
  if (!member || member.workspaceId !== workspaceId) throw Errors.notFound('Workspace member');

  await db.workspaceMember.delete({ where: { id: memberId } });
  await recordAudit({ organizationId: access.organization.id, action: 'workspace.member_removed', targetType: 'user', targetId: member.userId, metadata: { workspaceId }, ...auditActor(actor, meta) });
  await createNotification({
    userId: member.userId,
    organizationId: access.organization.id,
    category: 'team',
    type: 'team.workspace_access_removed',
    title: `You were removed from ${access.workspace.name}`,
    body: `${actor.name} removed your access to the ${access.workspace.name} workspace.`,
    email: { to: member.user.email },
  }).catch((error) => console.error('[notifications] workspace member removed', error));
}

// ---------------------------------------------------------------------------
// Context switching (active organization / workspace stored on the session)
// ---------------------------------------------------------------------------

export async function switchContext(
  userId: string,
  sessionId: string,
  input: { organizationId?: string; workspaceId?: string },
): Promise<{ organizationId: string | null; workspaceId: string | null }> {
  if (input.workspaceId) {
    const workspace = await db.workspace.findUnique({ where: { id: input.workspaceId }, include: { organization: true } });
    if (!workspace || workspace.deletedAt || workspace.organization.deletedAt || workspace.organization.status !== 'ACTIVE') {
      throw Errors.notFound('Workspace');
    }
    const orgMember = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: workspace.organizationId, userId } },
    });
    if (!orgMember) throw Errors.notFound('Workspace');
    if (orgMember.role !== 'OWNER' && orgMember.role !== 'ADMIN') {
      const wsMember = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: workspace.id, userId } },
      });
      if (!wsMember) throw Errors.notFound('Workspace');
    }
    await db.session.update({
      where: { id: sessionId },
      data: { activeOrganizationId: workspace.organizationId, activeWorkspaceId: workspace.id },
    });
    return { organizationId: workspace.organizationId, workspaceId: workspace.id };
  }

  if (input.organizationId) {
    const membership = await db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: input.organizationId, userId } },
      include: { organization: true },
    });
    if (!membership || membership.organization.deletedAt || membership.organization.status !== 'ACTIVE') {
      throw Errors.notFound('Organization');
    }
    const isAdmin = membership.role === 'OWNER' || membership.role === 'ADMIN';
    const workspace = await db.workspace.findFirst({
      where: {
        organizationId: input.organizationId,
        deletedAt: null,
        ...(isAdmin ? {} : { members: { some: { userId } } }),
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    await db.session.update({
      where: { id: sessionId },
      data: { activeOrganizationId: input.organizationId, activeWorkspaceId: workspace?.id ?? null },
    });
    return { organizationId: input.organizationId, workspaceId: workspace?.id ?? null };
  }

  throw Errors.badRequest('Provide an organization or workspace to switch to.');
}

// ---------------------------------------------------------------------------
// Activity feed & billing overview
// ---------------------------------------------------------------------------

export async function listOrganizationActivity(actor: ServiceActor, organizationId: string, page: number, limit: number) {
  await requireOrgAccess(actor.id, organizationId, 'activity:read');
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where: { organizationId } }),
    db.auditLog.findMany({
      where: { organizationId },
      include: { actor: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorName: row.actor?.name ?? row.actorEmail ?? 'System',
      actorEmail: row.actor?.email ?? row.actorEmail ?? null,
      targetType: row.targetType,
      targetId: row.targetId,
      metadata: row.metadata,
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getOrganizationBillingOverview(actor: ServiceActor, organizationId: string) {
  await requireOrgAccess(actor.id, organizationId, 'billing:read');
  const [billing, plans] = await Promise.all([
    getOrgBilling(organizationId),
    db.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
  ]);
  return { billing, plans };
}
