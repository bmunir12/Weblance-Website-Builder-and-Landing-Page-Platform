import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SettingsNav } from '@/components/app/settings-nav';

export const metadata: Metadata = {
  title: { default: 'Settings', template: '%s · Weblance' },
  description: 'Manage your Weblance profile, security, notifications, organization, workspaces and plan.',
};

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-6">
      <SettingsNav />
      {children}
    </div>
  );
}
