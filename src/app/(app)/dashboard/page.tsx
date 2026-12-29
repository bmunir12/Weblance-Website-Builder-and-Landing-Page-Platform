import type { Metadata } from 'next';
import { DashboardView } from '@/components/app/dashboard-view';

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Live overview of your Weblance workspace: traffic, leads, websites, plan usage and recent activity.',
};

export default function DashboardPage() {
  return <DashboardView />;
}
