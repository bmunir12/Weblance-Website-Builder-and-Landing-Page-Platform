import { beforeEach, describe, expect, it } from 'vitest';
import { GET as auditLogsRoute } from '@/app/api/admin/audit-logs/route';
import { GET as adminOrgsRoute } from '@/app/api/admin/organizations/route';
import { GET as overviewRoute } from '@/app/api/admin/overview/route';
import { POST as activateUserRoute } from '@/app/api/admin/users/[id]/activate/route';
import { POST as suspendUserRoute } from '@/app/api/admin/users/[id]/suspend/route';
import { GET as adminUsersRoute } from '@/app/api/admin/users/route';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { GET as getSession } from '@/app/api/auth/session/route';
import { db, resetDatabase } from '@tests/helpers/db';
import { createOrgFor, createTestUser, DEFAULT_PASSWORD, sessionFor, uniqueEmail } from '@tests/helpers/factories';
import { callRoute, cookieValue } from '@tests/helpers/http';

beforeEach(async () => {
  await resetDatabase();
});

async function setupAdmin() {
  const admin = await createTestUser({ email: uniqueEmail('admin'), name: 'Platform Admin', isPlatformAdmin: true });
  const session = await sessionFor(admin);
  return { admin, cookie: session.cookie, session };
}

describe('platform admin access control', () => {
  it('rejects anonymous callers with 401 and regular users with 403 on every admin endpoint', async () => {
    const { admin } = await setupAdmin();
    const regular = await createTestUser({ email: uniqueEmail('regular') });
    const regularCookie = (await sessionFor(regular)).cookie;
    const target = await createTestUser({ email: uniqueEmail('target') });

    const endpoints: Array<[string, () => Promise<{ status: number; body: any }>]> = [
      ['GET overview', () => callRoute(overviewRoute, '/api/admin/overview', { cookie: regularCookie })],
      ['GET users', () => callRoute(adminUsersRoute, '/api/admin/users', { cookie: regularCookie })],
      ['GET organizations', () => callRoute(adminOrgsRoute, '/api/admin/organizations', { cookie: regularCookie })],
      ['GET audit logs', () => callRoute(auditLogsRoute, '/api/admin/audit-logs', { cookie: regularCookie })],
      ['POST suspend', () => callRoute(suspendUserRoute, `/api/admin/users/${target.id}/suspend`, { method: 'POST', cookie: regularCookie })],
      ['POST activate', () => callRoute(activateUserRoute, `/api/admin/users/${target.id}/activate`, { method: 'POST', cookie: regularCookie })],
    ];

    for (const [label, attempt] of endpoints) {
      const res = await attempt();
      expect(res.status, label).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(res.body.error.message).toBe('Administrator access is required.');
    }

    const anonymous: Array<() => Promise<{ status: number }>> = [
      () => callRoute(overviewRoute, '/api/admin/overview'),
      () => callRoute(adminUsersRoute, '/api/admin/users'),
      () => callRoute(adminOrgsRoute, '/api/admin/organizations'),
      () => callRoute(auditLogsRoute, '/api/admin/audit-logs'),
      () => callRoute(suspendUserRoute, `/api/admin/users/${target.id}/suspend`, { method: 'POST' }),
      () => callRoute(activateUserRoute, `/api/admin/users/${target.id}/activate`, { method: 'POST' }),
    ];
    for (const attempt of anonymous) {
      expect((await attempt()).status).toBe(401);
    }

    // Nothing happened to the target user or the audit trail.
    expect((await db.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('ACTIVE');
    expect(await db.auditLog.count({ where: { action: { startsWith: 'admin.' } } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: admin.id } })).isPlatformAdmin).toBe(true);
  });

  it('lets a platform administrator without any organization use the admin API', async () => {
    const { admin, cookie } = await setupAdmin();
    const res = await callRoute(overviewRoute, '/api/admin/overview', { cookie });
    expect(res.status).toBe(200);
    expect(res.body.overview.users.total).toBe(1);
    // The admin account is deliberately platform-level, not a tenant member.
    expect(await db.organizationMember.count({ where: { userId: admin.id } })).toBe(0);
  });
});

describe('admin overview metrics', () => {
  it('computes counts, sessions and billing figures from persisted records only', async () => {
    const { admin, cookie } = await setupAdmin();
    const member = await createTestUser({ email: uniqueEmail('member'), name: 'Org Owner' });
    await sessionFor(member); // second active session
    const suspended = await createTestUser({ email: uniqueEmail('suspended'), status: 'SUSPENDED' });
    const expiredSession = await sessionFor(suspended);
    await db.session.update({ where: { id: expiredSession.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const revoked = await createTestUser({ email: uniqueEmail('revoked') });
    const revokedSession = await sessionFor(revoked);
    await db.session.update({ where: { id: revokedSession.sessionId }, data: { revokedAt: new Date() } });

    const org = await createOrgFor(member, 'Metrics Org', 'Main');
    // A deleted organization and a deleted user must not be counted.
    const deletedOrgOwner = await createTestUser({ email: uniqueEmail('deleted-org') });
    const deletedOrg = await createOrgFor(deletedOrgOwner, 'Deleted Org');
    await db.organization.update({ where: { id: deletedOrg.organizationId }, data: { deletedAt: new Date() } });
    await db.user.update({ where: { id: deletedOrgOwner.id }, data: { deletedAt: new Date() } });

    // Real persisted website + payment records.
    const workspace = await db.workspace.findUniqueOrThrow({ where: { id: org.workspaceId } });
    await db.website.create({
      data: { organizationId: org.organizationId, workspaceId: workspace.id, name: 'Live Site', slug: 'live-site', status: 'PUBLISHED' },
    });
    await db.website.create({
      data: { organizationId: org.organizationId, workspaceId: workspace.id, name: 'Draft Site', slug: 'draft-site' },
    });
    await db.payment.create({
      data: {
        organizationId: org.organizationId,
        amount: 4900,
        currency: 'usd',
        status: 'SUCCEEDED',
        provider: 'manual',
      },
    });
    await db.payment.create({
      data: { organizationId: org.organizationId, amount: 1900, currency: 'usd', status: 'FAILED', provider: 'manual' },
    });

    const res = await callRoute(overviewRoute, '/api/admin/overview', { cookie });
    expect(res.status).toBe(200);
    const overview = res.body.overview;

    // Users: admin, member, suspended, revoked (deleted-org owner is soft-deleted).
    // Revoking a session does not deactivate the account, so three users are active.
    expect(overview.users).toEqual({ total: 4, active: 3, suspended: 1, newLast30Days: 4 });
    // Only the non-deleted organization is counted.
    expect(overview.organizations).toEqual({ total: 1, suspended: 0 });
    expect(overview.workspacesTotal).toBe(1);
    expect(overview.websites).toEqual({ total: 2, published: 1 });
    // Only the admin session and the member session are active and unexpired.
    expect(overview.activeSessions).toBe(2);
    // The seeded Free subscription is not a paid plan, so MRR is zero despite the payment rows.
    expect(overview.billing).toEqual({ paidSubscriptions: 0, mrrCents: 0, revenueCents: 4900, failedPayments: 1 });
    expect(overview.operations.jobsDead).toBe(0);
    expect(overview.operations.emailsFailed).toBe(0);
    expect(overview.operations.auditEvents24h).toBeGreaterThanOrEqual(2);
    expect(overview.users.active).not.toBe(overview.users.total);

    // Upgrading the organization to a paid plan is reflected in MRR (annual plans count as 1/12).
    const pro = await db.plan.findUniqueOrThrow({ where: { slug: 'pro' } });
    await db.subscription.update({ where: { organizationId: org.organizationId }, data: { planId: pro.id, interval: 'ANNUAL' } });
    const upgraded = await callRoute(overviewRoute, '/api/admin/overview', { cookie });
    expect(upgraded.body.overview.billing.paidSubscriptions).toBe(1);
    // Pro annual is $490 -> 49000 / 12 = 4083 cents.
    expect(upgraded.body.overview.billing.mrrCents).toBe(Math.round(pro.priceAnnual / 12));
    expect(upgraded.body.overview.billing.mrrCents).toBe(4083);
    expect(admin.isPlatformAdmin).toBe(true);
  });
});

describe('admin user directory', () => {
  it('lists users with organizations, search, pagination and lock state, without private fields', async () => {
    const { cookie } = await setupAdmin();
    const alice = await createTestUser({ email: 'alice@directory.test', name: 'Alice Anderson', verified: false });
    const bob = await createTestUser({ email: 'bob@directory.test', name: 'Bob Brown' });
    const carol = await createTestUser({ email: 'carol@directory.test', name: 'Carol Clark' });
    const org = await createOrgFor(bob, 'Bob Co');

    const all = await callRoute(adminUsersRoute, '/api/admin/users?page=1&limit=10', { cookie });
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(4);
    expect(all.body.totalPages).toBe(1);
    expect(all.body.items).toHaveLength(4);
    expect(all.text).not.toContain('passwordHash');
    expect(all.text).not.toContain(DEFAULT_PASSWORD);

    const aliceRow = all.body.items.find((user: any) => user.id === alice.id);
    expect(aliceRow).toMatchObject({
      email: 'alice@directory.test',
      name: 'Alice Anderson',
      status: 'ACTIVE',
      isPlatformAdmin: false,
      emailVerified: false,
      twoFactorEnabled: false,
      locked: false,
      organizations: [],
    });
    expect(aliceRow.lastLoginAt).toBeNull();
    expect(aliceRow.createdAt).toBeTruthy();

    const bobRow = all.body.items.find((user: any) => user.id === bob.id);
    expect(bobRow.organizations).toEqual([{ id: org.organizationId, name: 'Bob Co', role: 'OWNER' }]);

    // Search matches email or name, case-insensitively.
    const byName = await callRoute(adminUsersRoute, '/api/admin/users?query=ANDERSON', { cookie });
    expect(byName.body.total).toBe(1);
    expect(byName.body.items[0].id).toBe(alice.id);
    const byEmail = await callRoute(adminUsersRoute, '/api/admin/users?query=DIRECTORY.TEST', { cookie });
    expect(byEmail.body.total).toBe(3);
    const none = await callRoute(adminUsersRoute, '/api/admin/users?query=nobody-matches', { cookie });
    expect(none.body).toMatchObject({ items: [], total: 0, totalPages: 1 });

    // Pagination.
    const page1 = await callRoute(adminUsersRoute, '/api/admin/users?page=1&limit=2', { cookie });
    expect(page1.body).toMatchObject({ total: 4, page: 1, limit: 2, totalPages: 2 });
    expect(page1.body.items).toHaveLength(2);
    const page2 = await callRoute(adminUsersRoute, '/api/admin/users?page=2&limit=2', { cookie });
    expect(page2.body.items).toHaveLength(2);
    const ids = new Set([...page1.body.items, ...page2.body.items].map((user: any) => user.id));
    expect(ids.size).toBe(4);
    expect((await callRoute(adminUsersRoute, '/api/admin/users?page=0', { cookie })).status).toBe(422);
    expect((await callRoute(adminUsersRoute, '/api/admin/users?limit=500', { cookie })).status).toBe(422);

    // Locked users are flagged from the real lockout timestamp (past timestamps are ignored).
    await db.user.update({ where: { id: carol.id }, data: { lockedUntil: new Date(Date.now() + 600_000) } });
    await db.user.update({ where: { id: alice.id }, data: { lockedUntil: new Date(Date.now() - 600_000) } });
    const locked = await callRoute(adminUsersRoute, '/api/admin/users?query=carol', { cookie });
    expect(locked.body.items[0].locked).toBe(true);
    const unlocked = await callRoute(adminUsersRoute, '/api/admin/users?query=alice', { cookie });
    expect(unlocked.body.items[0].locked).toBe(false);
  });
});

describe('suspending and reactivating accounts', () => {
  it('suspends a user, revokes every session immediately, blocks login and records an audit trail', async () => {
    const { admin, cookie } = await setupAdmin();
    const target = await createTestUser({ email: uniqueEmail('suspect'), name: 'Suspect User' });
    const first = await sessionFor(target);
    const second = await sessionFor(target);
    await createOrgFor(target, 'Suspect Holdings');
    await db.user.update({ where: { id: target.id }, data: { failedLoginAttempts: 3, lockedUntil: new Date(Date.now() + 600_000) } });

    const res = await callRoute(suspendUserRoute, `/api/admin/users/${target.id}/suspend`, { method: 'POST', cookie });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: target.id,
      status: 'SUSPENDED',
      revokedSessions: 2,
      message: 'User suspended and signed out of all sessions.',
    });

    const stored = await db.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(stored.status).toBe('SUSPENDED');
    const sessions = await db.session.findMany({ where: { userId: target.id } });
    expect(sessions).toHaveLength(2);
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);

    // Existing cookies stop working immediately.
    for (const session of [first, second]) {
      const check = await callRoute(getSession, '/api/auth/session', { cookie: session.cookie });
      expect(check.body.authenticated).toBe(false);
    }

    // Password login is refused with the documented suspended code and no session is created.
    const login = await callRoute(loginRoute, '/api/auth/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': '10.9.0.1' },
      body: { email: target.email, password: DEFAULT_PASSWORD },
    });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(cookieValue(login)).toBeNull();
    expect(await db.session.count({ where: { userId: target.id, revokedAt: null } })).toBe(0);

    // Audit entry is platform-level and records the previous state and revocations.
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'admin.user_suspended', targetId: target.id } });
    expect(audit).toMatchObject({
      actorId: admin.id,
      actorEmail: admin.email,
      targetType: 'user',
      organizationId: null,
    });
    expect(audit.metadata).toEqual({ email: target.email, previousStatus: 'ACTIVE', revokedSessions: 2 });

    // Suspending again is idempotent: no additional audit entry.
    const again = await callRoute(suspendUserRoute, `/api/admin/users/${target.id}/suspend`, { method: 'POST', cookie });
    expect(again.status).toBe(200);
    expect(again.body.status).toBe('SUSPENDED');
    expect(await db.auditLog.count({ where: { action: 'admin.user_suspended', targetId: target.id } })).toBe(1);

    // Overview reflects the suspension.
    const overview = await callRoute(overviewRoute, '/api/admin/overview', { cookie });
    expect(overview.body.overview.users.suspended).toBe(1);
    expect(overview.body.overview.users.active).toBe(1);
  });

  it('reactivates a user, clears lockouts and restores sign-in, while protecting admins and self', async () => {
    const { admin, cookie } = await setupAdmin();
    const otherAdmin = await createTestUser({ email: uniqueEmail('admin2'), isPlatformAdmin: true });
    const target = await createTestUser({ email: uniqueEmail('reactivate'), status: 'SUSPENDED' });
    await db.user.update({ where: { id: target.id }, data: { failedLoginAttempts: 4, lockedUntil: new Date(Date.now() + 600_000) } });

    // Guards: self, other platform admins and unknown ids.
    const self = await callRoute(suspendUserRoute, `/api/admin/users/${admin.id}/suspend`, { method: 'POST', cookie });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('SELF_STATUS_CHANGE');
    const selfActivate = await callRoute(activateUserRoute, `/api/admin/users/${admin.id}/activate`, { method: 'POST', cookie });
    expect(selfActivate.status).toBe(400);
    expect(selfActivate.body.error.code).toBe('SELF_STATUS_CHANGE');
    const adminTarget = await callRoute(suspendUserRoute, `/api/admin/users/${otherAdmin.id}/suspend`, { method: 'POST', cookie });
    expect(adminTarget.status).toBe(403);
    expect(adminTarget.body.error.message).toContain('Platform administrators cannot be suspended');
    expect((await db.user.findUniqueOrThrow({ where: { id: otherAdmin.id } })).status).toBe('ACTIVE');
    const missing = await callRoute(suspendUserRoute, '/api/admin/users/does-not-exist/suspend', { method: 'POST', cookie });
    expect(missing.status).toBe(404);
    const missingActivate = await callRoute(activateUserRoute, '/api/admin/users/does-not-exist/activate', { method: 'POST', cookie });
    expect(missingActivate.status).toBe(404);

    // Reactivation clears the lockout counters.
    const res = await callRoute(activateUserRoute, `/api/admin/users/${target.id}/activate`, { method: 'POST', cookie });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: target.id, status: 'ACTIVE', revokedSessions: 0, message: 'User reactivated.' });
    const stored = await db.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(stored.status).toBe('ACTIVE');
    expect(stored.failedLoginAttempts).toBe(0);
    expect(stored.lockedUntil).toBeNull();

    const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'admin.user_activated', targetId: target.id } });
    expect(audit.actorId).toBe(admin.id);
    expect(audit.metadata).toEqual({ email: target.email, previousStatus: 'SUSPENDED', revokedSessions: 0 });

    // The user can sign in again immediately.
    const login = await callRoute(loginRoute, '/api/auth/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': '10.9.0.2' },
      body: { email: target.email, password: DEFAULT_PASSWORD },
    });
    expect(login.status).toBe(200);
    expect(cookieValue(login)).toBeTruthy();

    // Activating an already-active user is a no-op without an extra audit row.
    const noop = await callRoute(activateUserRoute, `/api/admin/users/${target.id}/activate`, { method: 'POST', cookie });
    expect(noop.status).toBe(200);
    expect(await db.auditLog.count({ where: { action: 'admin.user_activated', targetId: target.id } })).toBe(1);

    // A soft-deleted account cannot be reactivated through the admin API.
    const deleted = await createTestUser({ email: uniqueEmail('deleted'), status: 'SUSPENDED' });
    await db.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    expect((await callRoute(activateUserRoute, `/api/admin/users/${deleted.id}/activate`, { method: 'POST', cookie })).status).toBe(404);
  });
});

describe('admin organizations and audit logs', () => {
  it('lists live organizations with owner, plan and counts, supporting search and excluding deleted tenants', async () => {
    const { cookie } = await setupAdmin();
    const ownerA = await createTestUser({ email: uniqueEmail('owner-a'), name: 'Owner A' });
    const orgA = await createOrgFor(ownerA, 'Alpha Agency', 'Main');
    const ownerB = await createTestUser({ email: uniqueEmail('owner-b'), name: 'Owner B' });
    const orgB = await createOrgFor(ownerB, 'Beta Builders', 'Main');
    const ownerDeleted = await createTestUser({ email: uniqueEmail('owner-deleted') });
    const deletedOrg = await createOrgFor(ownerDeleted, 'Gamma Gone');

    // Real related rows: an extra member, a website, and a paid plan.
    await db.organization.update({ where: { id: deletedOrg.organizationId }, data: { deletedAt: new Date() } });
    await db.organizationMember.create({ data: { organizationId: orgA.organizationId, userId: ownerB.id, role: 'EDITOR' } });
    await db.website.create({
      data: { organizationId: orgA.organizationId, workspaceId: orgA.workspaceId, name: 'Alpha Site', slug: 'alpha-site' },
    });
    const starter = await db.plan.findUniqueOrThrow({ where: { slug: 'starter' } });
    await db.subscription.update({ where: { organizationId: orgB.organizationId }, data: { planId: starter.id } });

    const all = await callRoute(adminOrgsRoute, '/api/admin/organizations', { cookie });
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);
    expect(all.body.items.map((org: any) => org.name).sort()).toEqual(['Alpha Agency', 'Beta Builders']);

    const alpha = all.body.items.find((org: any) => org.id === orgA.organizationId);
    expect(alpha).toMatchObject({
      name: 'Alpha Agency',
      slug: 'alpha-agency',
      status: 'ACTIVE',
      owner: { id: ownerA.id, name: 'Owner A', email: ownerA.email },
      planName: 'Free',
      planSlug: 'free',
      members: 2,
      workspaces: 1,
      websites: 1,
    });
    expect(alpha.createdAt).toBeTruthy();

    const beta = all.body.items.find((org: any) => org.id === orgB.organizationId);
    expect(beta).toMatchObject({ planName: 'Starter', planSlug: 'starter', members: 1, websites: 0 });

    // Search by name or slug.
    const byName = await callRoute(adminOrgsRoute, '/api/admin/organizations?query=beta', { cookie });
    expect(byName.body.total).toBe(1);
    expect(byName.body.items[0].id).toBe(orgB.organizationId);
    const bySlug = await callRoute(adminOrgsRoute, '/api/admin/organizations?query=alpha-agency', { cookie });
    expect(bySlug.body.total).toBe(1);
    expect(bySlug.body.items[0].id).toBe(orgA.organizationId);
    // Deleted organizations never show up, even when searched for explicitly.
    const deletedSearch = await callRoute(adminOrgsRoute, '/api/admin/organizations?query=Gamma', { cookie });
    expect(deletedSearch.body).toMatchObject({ items: [], total: 0, totalPages: 1 });

    // Pagination.
    const paged = await callRoute(adminOrgsRoute, '/api/admin/organizations?page=2&limit=1', { cookie });
    expect(paged.body).toMatchObject({ total: 2, page: 2, limit: 1, totalPages: 2 });
    expect(paged.body.items).toHaveLength(1);
  });

  it('filters the platform audit log by action and free text and enriches actor/organization names', async () => {
    const { admin, cookie } = await setupAdmin();
    const owner = await createTestUser({ email: 'audited.owner@example.test', name: 'Audited Owner' });
    const org = await createOrgFor(owner, 'Audit Org');
    const victim = await createTestUser({ email: 'audited.victim@example.test', name: 'Audit Victim' });
    await callRoute(suspendUserRoute, `/api/admin/users/${victim.id}/suspend`, { method: 'POST', cookie, headers: { 'x-forwarded-for': '10.9.9.9' } });
    await callRoute(activateUserRoute, `/api/admin/users/${victim.id}/activate`, { method: 'POST', cookie });

    const all = await callRoute(auditLogsRoute, '/api/admin/audit-logs?limit=50', { cookie });
    expect(all.status).toBe(200);
    // 2 org-creation events + suspend + activate.
    expect(all.body.total).toBe(4);
    expect(all.body.items.map((item: any) => item.action).sort()).toEqual([
      'admin.user_activated',
      'admin.user_suspended',
      'organization.created',
      'workspace.created',
    ]);

    const suspendedRow = all.body.items.find((item: any) => item.action === 'admin.user_suspended');
    expect(suspendedRow).toMatchObject({
      actorName: 'Platform Admin',
      actorEmail: admin.email,
      organizationId: null,
      organizationName: null,
      targetType: 'user',
      targetId: victim.id,
      ipAddress: '10.9.9.9',
    });
    expect(suspendedRow.metadata).toEqual({ email: victim.email, previousStatus: 'ACTIVE', revokedSessions: 0 });

    const createdRow = all.body.items.find((item: any) => item.action === 'organization.created');
    expect(createdRow).toMatchObject({
      actorName: 'Audited Owner',
      actorEmail: 'audited.owner@example.test',
      organizationId: org.organizationId,
      organizationName: 'Audit Org',
      targetType: 'organization',
      targetId: org.organizationId,
    });

    // Exact action filter.
    const onlySuspended = await callRoute(auditLogsRoute, '/api/admin/audit-logs?action=admin.user_suspended', { cookie });
    expect(onlySuspended.body.total).toBe(1);
    expect(onlySuspended.body.items[0].action).toBe('admin.user_suspended');

    // Free-text query matches action names and actor emails.
    const byQueryAction = await callRoute(auditLogsRoute, '/api/admin/audit-logs?query=user_', { cookie });
    expect(byQueryAction.body.items.map((item: any) => item.action).sort()).toEqual(['admin.user_activated', 'admin.user_suspended']);
    const byActor = await callRoute(auditLogsRoute, '/api/admin/audit-logs?query=audited.owner', { cookie });
    expect(byActor.body.total).toBe(2);
    expect(byActor.body.items.every((item: any) => item.organizationName === 'Audit Org')).toBe(true);

    // Combined filters and pagination.
    const combined = await callRoute(
      auditLogsRoute,
      `/api/admin/audit-logs?action=admin.user_activated&query=${encodeURIComponent(admin.email)}`,
      { cookie },
    );
    expect(combined.body.total).toBe(1);
    const paged = await callRoute(auditLogsRoute, '/api/admin/audit-logs?page=2&limit=3', { cookie });
    expect(paged.body).toMatchObject({ total: 4, page: 2, limit: 3, totalPages: 2 });
    expect(paged.body.items).toHaveLength(1);
    expect(admin.isPlatformAdmin).toBe(true);
  });
});
