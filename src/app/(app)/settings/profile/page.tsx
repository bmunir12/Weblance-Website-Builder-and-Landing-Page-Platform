import type { Metadata } from 'next';
import { ProfileView } from '@/components/app/settings-profile-view';

export const metadata: Metadata = { title: 'Profile' };

export default function ProfileSettingsPage() {
  return <ProfileView />;
}
