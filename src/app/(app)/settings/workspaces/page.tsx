import type { Metadata } from 'next';
import { WorkspacesSettingsView } from '@/components/app/settings-workspaces-view';

export const metadata: Metadata = { title: 'Workspaces' };

export default function WorkspacesSettingsPage() {
  return <WorkspacesSettingsView />;
}
