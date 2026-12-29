import type { Metadata } from 'next';
import { TeamView } from '@/components/app/team-view';

export const metadata: Metadata = {
  title: 'Team',
  description: 'Manage organization members, roles and invitations on Weblance.',
};

export default function TeamPage() {
  return <TeamView />;
}
