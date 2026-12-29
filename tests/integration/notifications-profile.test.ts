import { beforeEach, describe, expect, it } from 'vitest';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { GET as mediaRoute } from '@/app/api/media/[...key]/route';
import { DELETE as deleteNotificationRoute, PATCH as patchNotificationRoute } from '@/app/api/notifications/[id]/route';
import { GET as listNotificationsRoute } from '@/app/api/notifications/route';
import { GET as getPreferencesRoute, PUT as putPreferencesRoute } from '@/app/api/notifications/preferences/route';
import { POST as readAllRoute } from '@/app/api/notifications/read-all/route';
import { POST as registerRoute } from '@/app/api/auth/register/route';
import { DELETE as deleteAvatarRoute, POST as uploadAvatarRoute } from '@/app/api/users/me/avatar/route';
import { GET as loginHistoryRoute } from '@/app/api/users/me/login-history/route';
import { DELETE as deleteAccountRoute, GET as getMeRoute, PATCH as patchMeRoute } from '@/app/api/users/me/route';
import { GET as securityRoute } from '@/app/api/users/me/security/route';
import { DELETE as deleteSessionRoute } from '@/app/api/users/me/sessions/[id]/route';
import { POST as revokeOthersRoute } from '@/app/api/users/me/sessions/revoke-others/route';
import { MAX_AVATAR_BYTES, SESSION_COOKIE } from '@/lib/constants';
import { createNotification } from '@/lib/notifications';
import { getStorage } from '@/lib/storage';
import { db, resetDatabase } from '@tests/helpers/db';
import { addOrgMember, createOrgFor, createTestUser, DEFAULT_PASSWORD, sessionFor, uniqueEmail } from '@tests/helpers/factories';
import { callRoute, cookieHeaderFor, cookieValue } from '@tests/helpers/http';

beforeEach(async () => {
  await resetDatabase();
});

async function setupUser(prefix = 'user', name = 'Test Person') {
  const user = await createTestUser({ email: uniqueEmail(prefix), name });
  const session = await sessionFor(user, { ip: '203.0.113.10', userAgent: 'Vitest Agent/1.0' });
  return { user, cookie: session.cookie, session };
}

const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)]);

function imageForm(data: Buffer, filename = 'avatar.png', type = 'image/png'): FormData {
  const form = new FormData();
  form.append('file', new File([Uint8Array.from(data)], filename, { type }));
  return form;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

describe('profile', () => {
  it('returns the sanitized current user and requires authentication', async () => {
    const { user, cookie } = await setupUser('profile', 'Ada Lovelace');

    const res = await callRoute(getMeRoute, '/api/users/me', { cookie });
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: user.id,
      email: user.email,
      name: 'Ada Lovelace',
      avatarUrl: null,
      emailVerified: true,
      isPlatformAdmin: false,
      theme: 'light',
      timezone: null,
      createdAt: user.createdAt.toISOString(),
      twoFactorEnabled: false,
      hasPassword: true,
    });
    expect(res.text).not.toContain('passwordHash');
    expect(res.text).not.toContain(DEFAULT_PASSWORD);
    expect(res.text).not.toContain(user.passwordHash);

    expect((await callRoute(getMeRoute, '/api/users/me')).status).toBe(401);
    expect((await callRoute(patchMeRoute, '/api/users/me', { method: 'PATCH', body: { name: 'Anon' } })).status).toBe(401);
  });

  it('updates name, timezone and theme with partial patches and validation', async () => {
    const { user, cookie } = await setupUser('patch');
    await db.user.update({ where: { id: user.id }, data: { timezone: 'Europe/Berlin', theme: 'dark' } });

    const rename = await callRoute(patchMeRoute, '/api/users/me', {
      method: 'PATCH',
      cookie,
      body: { name: '  Grace Hopper  ' },
    });
    expect(rename.status).toBe(200);
    expect(rename.body.user).toMatchObject({ name: 'Grace Hopper', timezone: 'Europe/Berlin', theme: 'dark' });

    const theme = await callRoute(patchMeRoute, '/api/users/me', { method: 'PATCH', cookie, body: { theme: 'system' } });
    expect(theme.status).toBe(200);
    expect(theme.body.user.theme).toBe('system');
    expect(theme.body.user.name).toBe('Grace Hopper');

    const tz = await callRoute(patchMeRoute, '/api/users/me', { method: 'PATCH', cookie, body: { timezone: null } });
    expect(tz.status).toBe(200);
    expect(tz.body.user.timezone).toBeNull();

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored).toMatchObject({ name: 'Grace Hopper', theme: 'system', timezone: null });

    // Every profile edit wrote a real audit entry with the changed field names.
    const audits = await db.auditLog.findMany({
      where: { actorId: user.id, action: 'user.profile_updated' },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((row) => row.metadata)).toEqual([{ fields: ['name'] }, { fields: ['theme'] }, { fields: ['timezone'] }]);
    expect(audits[0]).toMatchObject({ targetType: 'user', targetId: user.id, actorEmail: user.email });

    // Validation failures leave the stored profile untouched.
    for (const bad of [{ name: '' }, { name: '   ' }, { name: 'x'.repeat(81) }, { theme: 'neon' }, { theme: 5 }]) {
      const res = await callRoute(patchMeRoute, '/api/users/me', { method: 'PATCH', cookie, body: bad });
      expect(res.status, JSON.stringify(bad)).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const badTimezone = await callRoute(patchMeRoute, '/api/users/me', { method: 'PATCH', cookie, body: { timezone: 'x'.repeat(65) } });
    expect(badTimezone.status).toBe(422);
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ name: 'Grace Hopper', theme: 'system', timezone: null });
  });
});

// ---------------------------------------------------------------------------
// Avatar upload, serving and removal
// ---------------------------------------------------------------------------

describe('avatars', () => {
  it('stores a sniffed PNG and serves it through the authenticated media route', async () => {
    const { user, cookie } = await setupUser('avatar');
    const other = await setupUser('other-avatar');

    const upload = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(PNG_BYTES, 'photo.png'),
    });
    expect(upload.status).toBe(200);
    expect(upload.body.avatarUrl).toMatch(new RegExp(`^/api/media/avatars/${user.id}/[A-Za-z0-9_-]+\\.png$`));

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.avatarUrl).toBe(upload.body.avatarUrl);
    expect(await getStorage().get(upload.body.avatarUrl.replace('/api/media/', ''))).toEqual(PNG_BYTES);
    const audit = await db.auditLog.findFirstOrThrow({ where: { actorId: user.id, action: 'user.avatar_updated' } });
    expect(audit).toMatchObject({ targetType: 'user', targetId: user.id });

    // GET /api/users/me reflects the new URL.
    const me = await callRoute(getMeRoute, '/api/users/me', { cookie });
    expect(me.body.user.avatarUrl).toBe(upload.body.avatarUrl);

    // Serving requires a session.
    const anon = await callRoute(mediaRoute, upload.body.avatarUrl);
    expect(anon.status).toBe(401);
    expect(anon.body.error.code).toBe('UNAUTHORIZED');

    // Any signed-in user can load the avatar (e.g. team member avatars); content is served with safe headers.
    const served = await callRoute(mediaRoute, upload.body.avatarUrl, { cookie: other.cookie });
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('content-length')).toBe(String(PNG_BYTES.length));
    expect(served.headers.get('cache-control')).toBe('private, max-age=300');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');

    // Only the avatars/ namespace is exposed, and unknown keys are plain 404s.
    await getStorage().put('exports/secret.txt', Buffer.from('top secret'));
    const secret = await callRoute(mediaRoute, '/api/media/exports/secret.txt', { cookie });
    expect(secret.status).toBe(404);
    expect(secret.text).not.toContain('top secret');
    const missing = await callRoute(mediaRoute, `/api/media/avatars/${user.id}/missing.png`, { cookie });
    expect(missing.status).toBe(404);

    // Uploading a replacement deletes the previous object.
    const jpegBytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 3)]);
    const second = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(jpegBytes, 'photo.jpg', 'image/jpeg'),
    });
    expect(second.status).toBe(200);
    expect(second.body.avatarUrl).toMatch(new RegExp(`^/api/media/avatars/${user.id}/[A-Za-z0-9_-]+\\.jpg$`));
    expect(second.body.avatarUrl).not.toBe(upload.body.avatarUrl);
    expect((await callRoute(mediaRoute, upload.body.avatarUrl, { cookie })).status).toBe(404);
    const secondServed = await callRoute(mediaRoute, second.body.avatarUrl, { cookie });
    expect(secondServed.status).toBe(200);
    expect(secondServed.headers.get('content-type')).toBe('image/jpeg');

    // Deleting removes the object and clears the profile URL.
    const removed = await callRoute(deleteAvatarRoute, '/api/users/me/avatar', { method: 'DELETE', cookie });
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ avatarUrl: null });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).avatarUrl).toBeNull();
    expect((await callRoute(mediaRoute, second.body.avatarUrl, { cookie })).status).toBe(404);
    expect(await db.auditLog.count({ where: { actorId: user.id, action: 'user.avatar_updated' } })).toBe(3);

    // Deleting when there is no avatar is harmless.
    const again = await callRoute(deleteAvatarRoute, '/api/users/me/avatar', { method: 'DELETE', cookie });
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ avatarUrl: null });
  });

  it('rejects missing, empty, oversized and spoofed uploads without storing anything', async () => {
    const { user, cookie } = await setupUser('bad-avatar');

    const requireFile = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', { method: 'POST', cookie });
    expect(requireFile.status).toBe(400);
    expect(requireFile.body.error.code).toBe('INVALID_UPLOAD');

    const noFile = new FormData();
    noFile.append('other', 'value');
    const missingFile = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', { method: 'POST', cookie, form: noFile });
    expect(missingFile.status).toBe(400);
    expect(missingFile.body.error.code).toBe('FILE_REQUIRED');

    const empty = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(Buffer.alloc(0), 'empty.png'),
    });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('EMPTY_FILE');

    const tooBig = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(Buffer.concat([PNG_BYTES, Buffer.alloc(MAX_AVATAR_BYTES)]), 'huge.png'),
    });
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error.code).toBe('FILE_TOO_LARGE');

    // An HTML document or SVG disguised as an image is refused because content is sniffed.
    const html = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(Buffer.from('<html><script>alert(1)</script></html>'), 'avatar.png', 'image/png'),
    });
    expect(html.status).toBe(400);
    expect(html.body.error.code).toBe('UNSUPPORTED_TYPE');
    const svg = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'avatar.svg', 'image/svg+xml'),
    });
    expect(svg.status).toBe(400);
    expect(svg.body.error.code).toBe('UNSUPPORTED_TYPE');

    // A GIF carries valid image magic but is not an allowed avatar format.
    const gif = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', {
      method: 'POST',
      cookie,
      form: imageForm(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(20, 1)]), 'anim.gif', 'image/gif'),
    });
    expect(gif.status).toBe(400);
    expect(gif.body.error.code).toBe('UNSUPPORTED_TYPE');

    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).avatarUrl).toBeNull();
    expect(await db.auditLog.count({ where: { actorId: user.id, action: 'user.avatar_updated' } })).toBe(0);

    // Uploading requires authentication.
    const anon = await callRoute(uploadAvatarRoute, '/api/users/me/avatar', { method: 'POST', form: imageForm(PNG_BYTES) });
    expect(anon.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

describe('notifications', () => {
  it('lists, paginates, marks read/unread, marks all read and deletes only the caller’s notifications', async () => {
    const { user, cookie } = await setupUser('notify');
    const other = await setupUser('notify-other');

    await createNotification({ userId: user.id, category: 'team', type: 'team.first', title: 'First', body: 'One', link: '/team' });
    await createNotification({ userId: user.id, category: 'billing', type: 'billing.second', title: 'Second', body: 'Two' });
    await createNotification({ userId: user.id, category: 'security', type: 'security.third', title: 'Third', body: 'Three', link: '/settings/security' });
    await createNotification({ userId: other.user.id, category: 'team', type: 'team.other', title: 'Other', body: 'Not yours' });

    const listed = await callRoute(listNotificationsRoute, '/api/notifications?page=1&limit=10', { cookie });
    expect(listed.status).toBe(200);
    expect(listed.body).toMatchObject({ total: 3, unread: 3, page: 1, limit: 10, totalPages: 1 });
    expect(listed.body.items).toHaveLength(3);
    expect(listed.body.items.map((item: any) => item.title).sort()).toEqual(['First', 'Second', 'Third']);
    const first = listed.body.items.find((item: any) => item.title === 'First');
    expect(first).toMatchObject({ type: 'team.first', body: 'One', link: '/team', read: false, organizationId: null });
    expect(first.createdAt).toBeTruthy();
    expect(listed.text).not.toContain('Not yours');

    // Newest first.
    const timestamps = listed.body.items.map((item: any) => Date.parse(item.createdAt));
    expect([...timestamps].sort((a, b) => b - a)).toEqual(timestamps);

    // Pagination.
    const page2 = await callRoute(listNotificationsRoute, '/api/notifications?page=2&limit=2', { cookie });
    expect(page2.body).toMatchObject({ total: 3, unread: 3, page: 2, limit: 2, totalPages: 2 });
    expect(page2.body.items).toHaveLength(1);
    expect((await callRoute(listNotificationsRoute, '/api/notifications?page=0', { cookie })).status).toBe(422);
    expect((await callRoute(listNotificationsRoute, '/api/notifications?limit=51', { cookie })).status).toBe(422);
    expect((await callRoute(listNotificationsRoute, '/api/notifications')).status).toBe(401);

    // Mark one read, then unread, then read again (idempotent).
    const target = listed.body.items.find((item: any) => item.title === 'Second');
    const read = await callRoute(patchNotificationRoute, `/api/notifications/${target.id}`, { method: 'PATCH', cookie, body: { read: true } });
    expect(read.status).toBe(200);
    expect(read.body).toEqual({ id: target.id, read: true });
    let afterRead = await callRoute(listNotificationsRoute, '/api/notifications', { cookie });
    expect(afterRead.body.unread).toBe(2);
    expect(afterRead.body.items.find((item: any) => item.id === target.id).read).toBe(true);

    const reread = await callRoute(patchNotificationRoute, `/api/notifications/${target.id}`, { method: 'PATCH', cookie, body: { read: true } });
    expect(reread.status).toBe(200);
    expect((await db.notification.findUniqueOrThrow({ where: { id: target.id } })).readAt).not.toBeNull();

    const unread = await callRoute(patchNotificationRoute, `/api/notifications/${target.id}`, { method: 'PATCH', cookie, body: { read: false } });
    expect(unread.status).toBe(200);
    expect(unread.body).toEqual({ id: target.id, read: false });
    afterRead = await callRoute(listNotificationsRoute, '/api/notifications', { cookie });
    expect(afterRead.body.unread).toBe(3);

    // Invalid payloads.
    expect((await callRoute(patchNotificationRoute, `/api/notifications/${target.id}`, { method: 'PATCH', cookie, body: {} })).status).toBe(422);
    expect(
      (await callRoute(patchNotificationRoute, `/api/notifications/${target.id}`, { method: 'PATCH', cookie, body: { read: 'yes' } })).status,
    ).toBe(422);

    // Mark read a second one, then mark-all-read only updates the remaining unread rows.
    const third = listed.body.items.find((item: any) => item.title === 'Third');
    await callRoute(patchNotificationRoute, `/api/notifications/${third.id}`, { method: 'PATCH', cookie, body: { read: true } });
    const readAll = await callRoute(readAllRoute, '/api/notifications/read-all', { method: 'POST', cookie });
    expect(readAll.status).toBe(200);
    expect(readAll.body).toEqual({ updated: 2 });
    const allRead = await callRoute(listNotificationsRoute, '/api/notifications', { cookie });
    expect(allRead.body.unread).toBe(0);
    expect(allRead.body.items.every((item: any) => item.read)).toBe(true);
    // Other users' notifications were untouched.
    expect(await db.notification.count({ where: { userId: other.user.id, readAt: null } })).toBe(1);
    // Nothing left to update.
    expect((await callRoute(readAllRoute, '/api/notifications/read-all', { method: 'POST', cookie })).body).toEqual({ updated: 0 });

    // Cross-user access is a 404 and leaves the victim's row intact.
    const otherTarget = (await db.notification.findFirstOrThrow({ where: { userId: other.user.id } })).id;
    expect(
      (await callRoute(patchNotificationRoute, `/api/notifications/${otherTarget}`, { method: 'PATCH', cookie, body: { read: true } })).status,
    ).toBe(404);
    expect((await callRoute(deleteNotificationRoute, `/api/notifications/${otherTarget}`, { method: 'DELETE', cookie })).status).toBe(404);
    expect(await db.notification.findUnique({ where: { id: otherTarget } })).not.toBeNull();
    expect((await callRoute(patchNotificationRoute, '/api/notifications/does-not-exist', { method: 'PATCH', cookie, body: { read: true } })).status).toBe(404);

    // Delete own notification.
    const del = await callRoute(deleteNotificationRoute, `/api/notifications/${target.id}`, { method: 'DELETE', cookie });
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ deleted: true, id: target.id });
    expect(await db.notification.findUnique({ where: { id: target.id } })).toBeNull();
    expect((await callRoute(deleteNotificationRoute, `/api/notifications/${target.id}`, { method: 'DELETE', cookie })).status).toBe(404);
    expect((await callRoute(listNotificationsRoute, '/api/notifications', { cookie })).body.total).toBe(2);
  });

  it('returns default preferences, persists overrides and applies them to new notifications and emails', async () => {
    const { user, cookie } = await setupUser('prefs');

    const initial = await callRoute(getPreferencesRoute, '/api/notifications/preferences', { cookie });
    expect(initial.status).toBe(200);
    expect(initial.body.preferences.map((pref: any) => pref.category)).toEqual(['security', 'team', 'billing', 'websites', 'forms', 'product']);
    expect(initial.body.preferences.every((pref: any) => pref.inApp === true && typeof pref.label === 'string' && typeof pref.description === 'string')).toBe(true);
    expect(Object.fromEntries(initial.body.preferences.map((pref: any) => [pref.category, pref.email]))).toEqual({
      security: true,
      team: true,
      billing: true,
      websites: true,
      forms: true,
      product: false,
    });
    expect(initial.body.preferences.find((pref: any) => pref.category === 'product').defaultEmail).toBe(false);

    // Save overrides for two categories.
    const save = await callRoute(putPreferencesRoute, '/api/notifications/preferences', {
      method: 'PUT',
      cookie,
      body: {
        preferences: [
          { category: 'team', inApp: false, email: false },
          { category: 'product', inApp: true, email: true },
        ],
      },
    });
    expect(save.status).toBe(200);
    expect(save.body.message).toBe('Notification preferences saved.');
    const byCategory = Object.fromEntries(save.body.preferences.map((pref: any) => [pref.category, pref]));
    expect(byCategory.team).toMatchObject({ inApp: false, email: false });
    expect(byCategory.product).toMatchObject({ inApp: true, email: true });
    expect(byCategory.security).toMatchObject({ inApp: true, email: true });
    // The two submitted categories were updated in place; the remaining defaults are untouched.
    expect(await db.notificationPreference.count({ where: { userId: user.id } })).toBe(6);
    expect(await db.notificationPreference.findUniqueOrThrow({ where: { userId_category: { userId: user.id, category: 'team' } } })).toMatchObject({
      inApp: false,
      email: false,
    });
    expect(await db.notificationPreference.findUniqueOrThrow({ where: { userId_category: { userId: user.id, category: 'product' } } })).toMatchObject({
      inApp: true,
      email: true,
    });
    expect(await db.notificationPreference.findUniqueOrThrow({ where: { userId_category: { userId: user.id, category: 'security' } } })).toMatchObject({
      inApp: true,
      email: true,
    });

    // Re-read returns the merged values.
    const reread = await callRoute(getPreferencesRoute, '/api/notifications/preferences', { cookie });
    expect(reread.body.preferences.find((pref: any) => pref.category === 'team')).toMatchObject({ inApp: false, email: false });
    expect(reread.body.preferences.find((pref: any) => pref.category === 'product')).toMatchObject({ inApp: true, email: true });

    // The team override suppresses both the in-app row and the email.
    await createNotification({
      userId: user.id,
      category: 'team',
      type: 'team.suppressed',
      title: 'Suppressed',
      body: 'Should not appear',
      email: { to: 'suppressed@example.test' },
    });
    expect(await db.notification.count({ where: { userId: user.id, type: 'team.suppressed' } })).toBe(0);
    expect(await db.emailMessage.count({ where: { to: 'suppressed@example.test' } })).toBe(0);

    // The product override enables both; email is delivered through the local transport.
    await createNotification({
      userId: user.id,
      category: 'product',
      type: 'product.enabled',
      title: 'Enabled',
      body: 'Should appear and send',
      email: { to: 'enabled@example.test' },
    });
    expect(await db.notification.count({ where: { userId: user.id, type: 'product.enabled' } })).toBe(1);
    const mail = await db.emailMessage.findFirst({ where: { to: 'enabled@example.test' } });
    expect(mail?.status).toBe('SENT');
    expect(mail?.subject).toBe('Enabled - Weblance');
    expect(mail?.template).toBe('product.enabled');

    // Validation.
    const unknown = await callRoute(putPreferencesRoute, '/api/notifications/preferences', {
      method: 'PUT',
      cookie,
      body: { preferences: [{ category: 'marketing-spam', inApp: true, email: true }] },
    });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('UNKNOWN_CATEGORY');
    expect(unknown.body.error.message).toContain('marketing-spam');

    expect((await callRoute(putPreferencesRoute, '/api/notifications/preferences', { method: 'PUT', cookie, body: { preferences: [] } })).status).toBe(422);
    expect((await callRoute(putPreferencesRoute, '/api/notifications/preferences', { method: 'PUT', cookie, body: {} })).status).toBe(422);
    expect(
      (await callRoute(putPreferencesRoute, '/api/notifications/preferences', { method: 'PUT', cookie, body: { preferences: [{ category: 'team', inApp: 'yes', email: false }] } })).status,
    ).toBe(422);
    expect((await callRoute(putPreferencesRoute, '/api/notifications/preferences', { method: 'PUT', body: { preferences: [{ category: 'team', inApp: true, email: true }] } })).status).toBe(401);
    expect((await callRoute(getPreferencesRoute, '/api/notifications/preferences')).status).toBe(401);

    // A bad batch is atomic: nothing from it is persisted.
    const mixed = await callRoute(putPreferencesRoute, '/api/notifications/preferences', {
      method: 'PUT',
      cookie,
      body: {
        preferences: [
          { category: 'security', inApp: false, email: false },
          { category: 'nope', inApp: true, email: true },
        ],
      },
    });
    expect(mixed.status).toBe(400);
    // The valid half of the batch was rolled back with the invalid entry.
    expect(
      await db.notificationPreference.findUniqueOrThrow({ where: { userId_category: { userId: user.id, category: 'security' } } }),
    ).toMatchObject({ inApp: true, email: true });
  });
});

// ---------------------------------------------------------------------------
// Sessions, security overview and login history
// ---------------------------------------------------------------------------

describe('sessions and login history', () => {
  it('lists active sessions with the current one flagged and revokes a single other session', async () => {
    const { user, cookie, session } = await setupUser('sessions');
    const second = await sessionFor(user, { ip: '198.51.100.7', userAgent: 'Second Browser/2.0' });
    const third = await sessionFor(user, { ip: '198.51.100.8', userAgent: 'Third Browser/3.0' });

    const overview = await callRoute(securityRoute, '/api/users/me/security', { cookie });
    expect(overview.status).toBe(200);
    expect(overview.body.sessions).toHaveLength(3);
    const current = overview.body.sessions.filter((entry: any) => entry.isCurrent);
    expect(current).toHaveLength(1);
    expect(current[0]).toMatchObject({ id: session.sessionId, ipAddress: '203.0.113.10', userAgent: 'Vitest Agent/1.0' });
    expect(current[0].createdAt).toBeTruthy();
    expect(current[0].expiresAt).toBeTruthy();
    expect(current[0].lastSeenAt).toBeTruthy();
    expect(overview.body).toMatchObject({ twoFactorEnabled: false, remainingRecoveryCodes: 0, hasPassword: true });
    expect(Array.isArray(overview.body.loginHistory)).toBe(true);

    // Cannot revoke the session currently in use.
    const self = await callRoute(deleteSessionRoute, `/api/users/me/sessions/${session.sessionId}`, { method: 'DELETE', cookie });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('CURRENT_SESSION');
    expect((await db.session.findUniqueOrThrow({ where: { id: session.sessionId } })).revokedAt).toBeNull();

    // Revoke another session: the row is revoked, its cookie stops working and an audit row is written.
    const revokeSecond = await callRoute(deleteSessionRoute, `/api/users/me/sessions/${second.sessionId}`, { method: 'DELETE', cookie });
    expect(revokeSecond.status).toBe(200);
    expect(revokeSecond.body).toEqual({ revoked: true });
    expect((await db.session.findUniqueOrThrow({ where: { id: second.sessionId } })).revokedAt).not.toBeNull();
    const staleCookie = await callRoute(getMeRoute, '/api/users/me', { cookie: second.cookie });
    expect(staleCookie.status).toBe(401);
    const audit = await db.auditLog.findFirstOrThrow({ where: { actorId: user.id, action: 'auth.session_revoked' } });
    expect(audit).toMatchObject({ targetType: 'session', targetId: second.sessionId });
    expect(audit.metadata).toEqual({});

    // Revoking an already revoked session is a no-op.
    const again = await callRoute(deleteSessionRoute, `/api/users/me/sessions/${second.sessionId}`, { method: 'DELETE', cookie });
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ revoked: false });

    // Unknown and foreign sessions are 404 (no cross-user revocation).
    const other = await setupUser('sessions-other');
    const foreign = await callRoute(deleteSessionRoute, `/api/users/me/sessions/${other.session.sessionId}`, { method: 'DELETE', cookie });
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('NOT_FOUND');
    expect((await db.session.findUniqueOrThrow({ where: { id: other.session.sessionId } })).revokedAt).toBeNull();
    expect((await callRoute(deleteSessionRoute, '/api/users/me/sessions/does-not-exist', { method: 'DELETE', cookie })).status).toBe(404);
    expect((await callRoute(deleteSessionRoute, `/api/users/me/sessions/${third.sessionId}`, { method: 'DELETE' })).status).toBe(401);

    // After revoking the second session only the current one and the third remain active.
    const after = await callRoute(securityRoute, '/api/users/me/security', { cookie });
    expect(after.body.sessions.map((entry: any) => entry.id).sort()).toEqual([session.sessionId, third.sessionId].sort());
    expect((await callRoute(getMeRoute, '/api/users/me', { cookie: third.cookie })).status).toBe(200);
  });

  it('revokes all other sessions at once while keeping the current one alive', async () => {
    const { user, cookie, session } = await setupUser('revoke-others');
    const second = await sessionFor(user, { ip: '198.51.100.20' });
    const third = await sessionFor(user, { ip: '198.51.100.21' });
    const other = await setupUser('bystander');

    const res = await callRoute(revokeOthersRoute, '/api/users/me/sessions/revoke-others', { method: 'POST', cookie });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ revokedSessions: 2, message: 'Signed out 2 other sessions.' });

    // Current session still valid; the others are dead.
    expect((await db.session.findUniqueOrThrow({ where: { id: session.sessionId } })).revokedAt).toBeNull();
    expect((await callRoute(getMeRoute, '/api/users/me', { cookie })).status).toBe(200);
    expect((await callRoute(getMeRoute, '/api/users/me', { cookie: second.cookie })).status).toBe(401);
    expect((await callRoute(getMeRoute, '/api/users/me', { cookie: third.cookie })).status).toBe(401);
    // Other users' sessions are untouched.
    expect((await callRoute(getMeRoute, '/api/users/me', { cookie: other.cookie })).status).toBe(200);

    const audit = await db.auditLog.findFirstOrThrow({ where: { actorId: user.id, action: 'auth.sessions_revoked' } });
    expect(audit.metadata).toEqual({ revokedSessions: 2 });

    // Nothing left to revoke.
    const repeat = await callRoute(revokeOthersRoute, '/api/users/me/sessions/revoke-others', { method: 'POST', cookie });
    expect(repeat.status).toBe(200);
    expect(repeat.body).toEqual({ revokedSessions: 0, message: 'There were no other active sessions to sign out.' });
    expect((await callRoute(revokeOthersRoute, '/api/users/me/sessions/revoke-others', { method: 'POST' })).status).toBe(401);
  });

  it('records successful and failed login attempts in the user’s own login history', async () => {
    const { user, cookie } = await setupUser('history');
    const other = await setupUser('history-other');

    // One failed then one successful login for this user, with a distinct IP.
    const failed = await callRoute(loginRoute, '/api/auth/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.44', 'user-agent': 'History Agent/1.0' },
      body: { email: user.email, password: 'Wrong!Password123' },
    });
    expect(failed.status).toBe(401);
    const ok = await callRoute(loginRoute, '/api/auth/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.45' },
      body: { email: user.email, password: DEFAULT_PASSWORD },
    });
    expect(ok.status).toBe(200);
    const historyToken = cookieValue(ok)!;
    // Use the newly created session for the history call.
    const historyCookie = `${SESSION_COOKIE}=${historyToken}`;

    const history = await callRoute(loginHistoryRoute, '/api/users/me/login-history', { cookie: historyCookie });
    expect(history.status).toBe(200);
    expect(history.body).toMatchObject({ total: 2, page: 1, totalPages: 1 });
    expect(history.body.items).toHaveLength(2);
    const [newest, oldest] = history.body.items;
    expect(newest).toMatchObject({ success: true, method: 'password', ipAddress: '192.0.2.45' });
    expect(oldest).toMatchObject({ success: false, method: 'password', ipAddress: '192.0.2.44', userAgent: 'History Agent/1.0' });
    expect(oldest.failureReason).toBeTruthy();
    expect(newest.createdAt).toBeTruthy();

    // Pagination.
    const paged = await callRoute(loginHistoryRoute, '/api/users/me/login-history?page=2&limit=1', { cookie: historyCookie });
    expect(paged.body).toMatchObject({ total: 2, page: 2, limit: 1, totalPages: 2 });
    expect(paged.body.items).toHaveLength(1);
    expect(paged.body.items[0].success).toBe(false);
    expect((await callRoute(loginHistoryRoute, '/api/users/me/login-history?limit=500', { cookie })).status).toBe(422);

    // History is strictly per-user.
    const otherHistory = await callRoute(loginHistoryRoute, '/api/users/me/login-history', { cookie: other.cookie });
    expect(otherHistory.body.total).toBe(0);
    expect(otherHistory.body.items).toEqual([]);
    expect((await callRoute(loginHistoryRoute, '/api/users/me/login-history')).status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Account deletion
// ---------------------------------------------------------------------------

describe('account deletion', () => {
  it('requires the correct password and the DELETE confirmation, and blocks owners of shared organizations', async () => {
    const { user, cookie } = await setupUser('delete-guard');
    const org = await createOrgFor(user, 'Shared Org');
    const colleague = await createTestUser({ email: uniqueEmail('colleague') });
    await addOrgMember(org.organizationId, colleague, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' });

    const wrongPassword = await callRoute(deleteAccountRoute, '/api/users/me', {
      method: 'DELETE',
      cookie,
      body: { password: 'NotThePassword1!', confirmation: 'DELETE' },
    });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('INVALID_PASSWORD');

    const missingPassword = await callRoute(deleteAccountRoute, '/api/users/me', { method: 'DELETE', cookie, body: { confirmation: 'DELETE' } });
    expect(missingPassword.status).toBe(400);
    expect(missingPassword.body.error.code).toBe('INVALID_PASSWORD');

    for (const confirmation of ['delete', 'Delete', 'DELETE ', 'yes', '']) {
      const res = await callRoute(deleteAccountRoute, '/api/users/me', {
        method: 'DELETE',
        cookie,
        body: { password: DEFAULT_PASSWORD, confirmation },
      });
      expect(res.status, JSON.stringify(confirmation)).toBe(422);
      expect(res.body.error.details[0].path).toBe('confirmation');
    }

    // Owner of an organization that still has other members must transfer ownership or remove them.
    const shared = await callRoute(deleteAccountRoute, '/api/users/me', {
      method: 'DELETE',
      cookie,
      body: { password: DEFAULT_PASSWORD, confirmation: 'DELETE' },
    });
    expect(shared.status).toBe(409);
    expect(shared.body.error.code).toBe('OWNERSHIP_REQUIRED');
    expect(shared.body.error.message).toContain('Shared Org');
    expect(await db.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    expect(await db.organization.findUnique({ where: { id: org.organizationId } })).not.toBeNull();
    expect(await db.auditLog.count({ where: { action: 'user.account_deleted', targetId: user.id } })).toBe(0);

    // Unauthenticated requests are rejected.
    expect((await callRoute(deleteAccountRoute, '/api/users/me', { method: 'DELETE', body: { password: DEFAULT_PASSWORD, confirmation: 'DELETE' } })).status).toBe(401);
    expect(colleague.isPlatformAdmin).toBe(false);
  });

  it('deletes a sole-member owner with their organizations, clears the cookie and frees the email for re-registration', async () => {
    const { user, cookie, session } = await setupUser('delete-sole', 'Sole Owner');
    const org = await createOrgFor(user, 'Solo Studio');
    const colleague = await createTestUser({ email: uniqueEmail('colleague') });
    // A colleague in a *different* organization the user merely belongs to must not block deletion.
    const otherOrg = await createOrgFor(colleague, 'Other Org');
    await addOrgMember(otherOrg.organizationId, user, 'VIEWER', { id: otherOrg.workspaceId, role: 'VIEWER' });

    const res = await callRoute(deleteAccountRoute, '/api/users/me', {
      method: 'DELETE',
      cookie,
      body: { password: DEFAULT_PASSWORD, confirmation: 'DELETE' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: true, deletedOrganizations: 1 });

    // The session cookie is cleared.
    const cleared = cookieHeaderFor(res);
    expect(cleared).toBeTruthy();
    expect(cleared).toMatch(/max-age=0/i);
    expect(cookieValue(res)).toBe('');

    // User, their sessions and the solely-owned organization are physically removed.
    expect(await db.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await db.session.findUnique({ where: { id: session.sessionId } })).toBeNull();
    expect(await db.organization.findUnique({ where: { id: org.organizationId } })).toBeNull();
    expect(await db.workspace.count({ where: { organizationId: org.organizationId } })).toBe(0);
    expect((await callRoute(getMeRoute, '/api/users/me', { cookie })).status).toBe(401);
    // The other organization and its owner remain intact, minus the deleted membership.
    expect(await db.organization.findUnique({ where: { id: otherOrg.organizationId } })).not.toBeNull();
    expect(await db.organizationMember.count({ where: { organizationId: otherOrg.organizationId, userId: user.id } })).toBe(0);
    expect(await db.workspaceMember.count({ where: { workspaceId: otherOrg.workspaceId, userId: user.id } })).toBe(0);

    // Audit entry is platform-level (actor deleted) and records what was removed.
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'user.account_deleted', targetId: user.id } });
    expect(audit).toMatchObject({ actorId: null, actorEmail: user.email, targetType: 'user', targetId: user.id });
    expect(audit.metadata).toEqual({ deletedOrganizations: 1 });

    // The email can be registered again as a brand-new account.
    const reRegister = await callRoute(registerRoute, '/api/auth/register', {
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.90' },
      body: { name: 'New Start', email: user.email, password: DEFAULT_PASSWORD, acceptTerms: true },
    });
    expect(reRegister.status).toBe(201);
    const fresh = await db.user.findUniqueOrThrow({ where: { email: user.email } });
    expect(fresh.id).not.toBe(user.id);
    expect(fresh.emailVerifiedAt).toBeNull();
  });

  it('lets a non-owner member delete their account without touching the organization, and OAuth-only users need no password', async () => {
    const owner = await createTestUser({ email: uniqueEmail('owner') });
    const org = await createOrgFor(owner, 'Shared Co');
    const member = await createTestUser({ email: uniqueEmail('member-delete') });
    const memberCookie = (await sessionFor(member)).cookie;
    await addOrgMember(org.organizationId, member, 'EDITOR', { id: org.workspaceId, role: 'EDITOR' });

    const res = await callRoute(deleteAccountRoute, '/api/users/me', {
      method: 'DELETE',
      cookie: memberCookie,
      body: { password: DEFAULT_PASSWORD, confirmation: 'DELETE' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: true, deletedOrganizations: 0 });
    expect(await db.user.findUnique({ where: { id: member.id } })).toBeNull();
    expect(await db.organization.findUnique({ where: { id: org.organizationId } })).not.toBeNull();
    expect(await db.organizationMember.count({ where: { organizationId: org.organizationId, userId: member.id } })).toBe(0);
    expect(await db.organizationMember.count({ where: { organizationId: org.organizationId, userId: owner.id } })).toBe(1);

    // An account created through OAuth has no password, so the password field is not required.
    const oauthUser = await db.user.create({
      data: {
        email: uniqueEmail('oauth-only'),
        name: 'OAuth Only',
        passwordHash: null,
        emailVerifiedAt: new Date(),
        theme: 'light',
      },
    });
    const oauthSession = await sessionFor(oauthUser);
    const oauthRes = await callRoute(deleteAccountRoute, '/api/users/me', {
      method: 'DELETE',
      cookie: oauthSession.cookie,
      body: { confirmation: 'DELETE' },
    });
    expect(oauthRes.status).toBe(200);
    expect(oauthRes.body).toEqual({ deleted: true, deletedOrganizations: 0 });
    expect(await db.user.findUnique({ where: { id: oauthUser.id } })).toBeNull();
  });
});
