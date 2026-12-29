import { db } from '../db';
import { Errors } from '../errors';
import { getNotificationPreferences, type NotificationPreferenceView } from '../notifications';
import { NOTIFICATION_CATEGORY_KEYS } from '../constants';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
  organizationId: string | null;
}

export async function listNotifications(userId: string, page: number, limit: number) {
  const where = { userId };
  const [total, unread, rows] = await Promise.all([
    db.notification.count({ where }),
    db.notification.count({ where: { userId, readAt: null } }),
    db.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  const items: NotificationItem[] = rows.map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    read: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
    organizationId: row.organizationId,
  }));

  return { items, total, unread, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  const notification = await db.notification.findFirst({ where: { id: notificationId, userId }, select: { id: true, readAt: true } });
  if (!notification) throw Errors.notFound('Notification');
  if (!notification.readAt) {
    await db.notification.update({ where: { id: notificationId }, data: { readAt: new Date() } });
  }
}

export async function markNotificationUnread(userId: string, notificationId: string): Promise<void> {
  const notification = await db.notification.findFirst({ where: { id: notificationId, userId }, select: { id: true } });
  if (!notification) throw Errors.notFound('Notification');
  await db.notification.update({ where: { id: notificationId }, data: { readAt: null } });
}

export async function markAllNotificationsRead(userId: string): Promise<{ updated: number }> {
  const result = await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return { updated: result.count };
}

export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
  const result = await db.notification.deleteMany({ where: { id: notificationId, userId } });
  if (result.count === 0) throw Errors.notFound('Notification');
}

export async function updateNotificationPreferences(
  userId: string,
  preferences: Array<{ category: string; inApp: boolean; email: boolean }>,
): Promise<NotificationPreferenceView[]> {
  for (const preference of preferences) {
    if (!NOTIFICATION_CATEGORY_KEYS.includes(preference.category)) {
      throw Errors.badRequest(`Unknown notification category "${preference.category}".`, 'UNKNOWN_CATEGORY');
    }
  }
  await db.$transaction(
    preferences.map((preference) =>
      db.notificationPreference.upsert({
        where: { userId_category: { userId, category: preference.category } },
        create: { userId, category: preference.category, inApp: preference.inApp, email: preference.email },
        update: { inApp: preference.inApp, email: preference.email },
      }),
    ),
  );
  return getNotificationPreferences(userId);
}
