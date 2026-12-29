import type { Metadata } from 'next';
import { ActivityView } from '@/components/app/activity-view';

export const metadata: Metadata = {
  title: 'Activity',
  description: 'Organization audit log: sign-ins, invitations, role changes and workspace updates.',
};

export default function ActivityPage() {
  return <ActivityView />;
}
