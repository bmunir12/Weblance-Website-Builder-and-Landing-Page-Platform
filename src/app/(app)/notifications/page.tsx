import type { Metadata } from 'next';
import { NotificationsView } from '@/components/app/notifications-view';
import { requireOrgContext } from '@/lib/auth/current';

export const metadata: Metadata = {
  title: 'Notifications',
  description: 'Your Weblance notifications: invitations, role changes, security alerts and billing updates.',
};

export default async function NotificationsPage() {
  const context = await requireOrgContext('/notifications');
  return <NotificationsView initialUnread={context.unreadNotifications} />;
}
