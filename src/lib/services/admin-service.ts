import type { UserStatus } from '@prisma/client';
import { recordAudit } from '../audit';
import { db } from '../db';
import { Errors } from '../errors';
import { revokeAllSessions } from '../auth/session';
import type { ServiceActor, ServiceMeta } from './types';

export interface AdminListQuery {
  query?: string;
  page: number;
  limit: number;
}

/** Aggregate platform metrics computed from persisted records. */
export async function getAdminOverview() {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    usersTotal,
    usersActive,
    usersSuspended,
    newUsers30d,
    organizationsTotal,
    organizationsSuspended,
    workspacesTotal,
    websitesTotal,
    websitesPublished,
    activeSessions,
    paidSubscriptions,
    paymentsSucceeded,
    paymentsFailed,
    emailsQueued,
    emailsFailed,
    jobsDead,
    auditEvents24h,
  ] = await Promise.all([
    db.user.count({ where: { deletedAt: null } }),
    db.user.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
    db.user.count({ where: { deletedAt: null, status: 'SUSPENDED' } }),
    db.user.count({ where: { deletedAt: null, createdAt: { gte: thirtyDaysAgo } } }),
    db.organization.count({ where: { deletedAt: null } }),
    db.organization.count({ where: { deletedAt: null, status: 'SUSPENDED' } }),
    // Tenant-owned records are only counted while their organization is live: soft-deleting
    // an organization must not leave phantom workspaces, websites or subscriptions in the metrics.
    db.workspace.count({ where: { deletedAt: null, organization: { deletedAt: null } } }),
    db.website.count({ where: { deletedAt: null, organization: { deletedAt: null } } }),
    db.website.count({ where: { deletedAt: null, status: 'PUBLISHED', organization: { deletedAt: null } } }),
    db.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    db.subscription.findMany({
      where: { status: { in: ['ACTIVE', 'TRIALING', 'PAST_DUE'] }, plan: { priceMonthly: { gt: 0 } }, organization: { deletedAt: null } },
      select: { interval: true, plan: { select: { priceMonthly: true, priceAnnual: true } } },
    }),
    db.payment.findMany({ where: { status: 'SUCCEEDED' }, select: { amount: true } }),
    db.payment.count({ where: { status: 'FAILED' } }),
    db.emailMessage.count({ where: { status: 'QUEUED' } }),
    db.emailMessage.count({ where: { status: 'FAILED' } }),
    db.job.count({ where: { status: 'DEAD' } }),
    db.auditLog.count({ where: { createdAt: { gte: oneDayAgo } } }),
  ]);

  // Monthly recurring revenue in cents: monthly plans count at face value, annual plans at 1/12.
  const mrrCents = paidSubscriptions.reduce((total, subscription) => {
    if (subscription.interval === 'ANNUAL') return total + Math.round(subscription.plan.priceAnnual / 12);
    return total + subscription.plan.priceMonthly;
  }, 0);
  const revenueCents = paymentsSucceeded.reduce((total, payment) => total + payment.amount, 0);

  return {
    users: { total: usersTotal, active: usersActive, suspended: usersSuspended, newLast30Days: newUsers30d },
    organizations: { total: organizationsTotal, suspended: organizationsSuspended },
    workspacesTotal,
    websites: { total: websitesTotal, published: websitesPublished },
    activeSessions,
    billing: {
      paidSubscriptions: paidSubscriptions.length,
      mrrCents,
      revenueCents,
      failedPayments: paymentsFailed,
    },
    operations: { emailsQueued, emailsFailed, jobsDead, auditEvents24h },
  };
}

export async function listAdminUsers(filters: AdminListQuery) {
  const search = filters.query?.trim();
  const where = search
    ? {
        OR: [
          { email: { contains: search, mode: 'insensitive' as const } },
          { name: { contains: search, mode: 'insensitive' as const } },
        ],
      }
    : {};

  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        isPlatformAdmin: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        lockedUntil: true,
        createdAt: true,
        twoFactor: { select: { confirmedAt: true } },
        orgMemberships: { select: { role: true, organization: { select: { id: true, name: true, deletedAt: true } } } },
        _count: { select: { sessions: true } },
      },
    }),
  ]);

  return {
    items: users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      isPlatformAdmin: user.isPlatformAdmin,
      emailVerified: user.emailVerifiedAt !== null,
      twoFactorEnabled: user.twoFactor?.confirmedAt != null,
      locked: user.lockedUntil !== null && user.lockedUntil.getTime() > Date.now(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      sessionCount: user._count.sessions,
      organizations: user.orgMemberships
        .filter((membership) => membership.organization.deletedAt === null)
        .map((membership) => ({ id: membership.organization.id, name: membership.organization.name, role: membership.role })),
    })),
    total,
    page: filters.page,
    limit: filters.limit,
    totalPages: Math.max(1, Math.ceil(total / filters.limit)),
  };
}

export async function setUserStatus(admin: ServiceActor, targetUserId: string, status: UserStatus, meta: ServiceMeta) {
  if (admin.id === targetUserId) {
    throw Errors.badRequest('You cannot change the status of your own account.', 'SELF_STATUS_CHANGE');
  }
  const target = await db.user.findUnique({ where: { id: targetUserId }, select: { id: true, email: true, status: true, isPlatformAdmin: true, deletedAt: true } });
  if (!target || target.deletedAt) throw Errors.notFound('User');
  if (target.isPlatformAdmin) {
    throw Errors.forbidden('Platform administrators cannot be suspended or modified from this panel.');
  }
  if (target.status === status) return { id: target.id, status: target.status };

  await db.user.update({
    where: { id: targetUserId },
    data: { status, ...(status === 'ACTIVE' ? { failedLoginAttempts: 0, lockedUntil: null } : {}) },
  });

  let revokedSessions = 0;
  if (status === 'SUSPENDED') {
    revokedSessions = await revokeAllSessions(targetUserId);
  }

  await recordAudit({
    actorId: admin.id,
    actorEmail: admin.email,
    action: status === 'SUSPENDED' ? 'admin.user_suspended' : 'admin.user_activated',
    targetType: 'user',
    targetId: targetUserId,
    metadata: { email: target.email, previousStatus: target.status, revokedSessions },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  });

  return { id: target.id, status, revokedSessions };
}

export async function listAdminOrganizations(filters: AdminListQuery) {
  const search = filters.query?.trim();
  const where = {
    deletedAt: null,
    ...(search
      ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { slug: { contains: search, mode: 'insensitive' as const } }] }
      : {}),
  };

  const [total, organizations] = await Promise.all([
    db.organization.count({ where }),
    db.organization.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        subscription: { include: { plan: { select: { name: true, slug: true } } } },
        _count: { select: { members: true, workspaces: { where: { deletedAt: null } }, websites: { where: { deletedAt: null } } } },
      },
    }),
  ]);

  return {
    items: organizations.map((organization) => ({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      createdAt: organization.createdAt.toISOString(),
      owner: organization.owner,
      planName: organization.subscription?.plan.name ?? 'Free',
      planSlug: organization.subscription?.plan.slug ?? 'free',
      members: organization._count.members,
      workspaces: organization._count.workspaces,
      websites: organization._count.websites,
    })),
    total,
    page: filters.page,
    limit: filters.limit,
    totalPages: Math.max(1, Math.ceil(total / filters.limit)),
  };
}

export async function listAdminAuditLogs(filters: AdminListQuery & { action?: string }) {
  const where = {
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.query
      ? {
          OR: [
            { action: { contains: filters.query, mode: 'insensitive' as const } },
            { actorEmail: { contains: filters.query, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      include: {
        actor: { select: { id: true, name: true, email: true } },
        organization: { select: { id: true, name: true } },
      },
    }),
  ]);

  return {
    items: rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorName: row.actor?.name ?? row.actorEmail ?? 'System',
      actorEmail: row.actor?.email ?? row.actorEmail ?? null,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      targetType: row.targetType,
      targetId: row.targetId,
      metadata: row.metadata,
      ipAddress: row.ipAddress,
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page: filters.page,
    limit: filters.limit,
    totalPages: Math.max(1, Math.ceil(total / filters.limit)),
  };
}
