import type { Metadata } from 'next';
import { NotificationPreferencesView } from '@/components/app/settings-notifications-view';

export const metadata: Metadata = { title: 'Notification settings' };

export default function NotificationSettingsPage() {
  return <NotificationPreferencesView />;
}
