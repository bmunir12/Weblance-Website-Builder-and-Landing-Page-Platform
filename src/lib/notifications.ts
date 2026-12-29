import { NOTIFICATION_CATEGORIES } from './constants';
import { db } from './db';
import { notificationTemplate } from './email/templates';
import { sendTransactionalEmail } from './mailer';
import { absoluteUrl } from './utils';

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]['key'];

export interface NotificationPreferenceView {
  category: string;
  label: string;
  description: string;
  inApp: boolean;
  email: boolean;
  defaultEmail: boolean;
}

/** Returns the effective notification preferences (defaults merged with stored overrides). */
export async function getNotificationPreferences(userId: string): Promise<NotificationPreferenceView[]> {
  const stored = await db.notificationPreference.findMany({ where: { userId } });
  const byCategory = new Map(stored.map((row) => [row.category, row]));
  return NOTIFICATION_CATEGORIES.map((config) => {
    const override = byCategory.get(config.key);
    return {
      category: config.key,
      label: config.label,
      description: config.description,
      inApp: override?.inApp ?? true,
      email: override?.email ?? config.defaultEmail,
      defaultEmail: config.defaultEmail,
    };
  });
}

export interface CreateNotificationInput {
  userId: string;
  organizationId?: string | null;
  category: NotificationCategory;
  /** Stable event identifier, e.g. "team.invitation_accepted". */
  type: string;
  title: string;
  body: string;
  /** App-relative link, e.g. "/team". */
  link?: string;
  /** When set, an email is sent if the user's email preference for the category is enabled. */
  email?: { to: string; heading?: string; ctaLabel?: string };
}

/**
 * Creates an in-app notification and (optionally) sends a transactional email,
 * honouring the user's per-category preferences.
 */
export async function createNotification(input: CreateNotificationInput): Promise<void> {
  const preferences = await getNotificationPreferences(input.userId);
  const pref = preferences.find((item) => item.category === input.category);
  const inApp = pref?.inApp ?? true;
  const email = pref?.email ?? false;

  if (inApp) {
    await db.notification.create({
      data: {
        userId: input.userId,
        organizationId: input.organizationId ?? null,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link ?? null,
      },
    });
  }

  if (email && input.email) {
    const rendered = notificationTemplate({
      title: input.email.heading ?? input.title,
      body: input.body,
      url: input.link ? absoluteUrl(input.link) : undefined,
      ctaLabel: input.email.ctaLabel,
    });
    await sendTransactionalEmail({
      to: input.email.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      template: input.type,
    });
  }
}
