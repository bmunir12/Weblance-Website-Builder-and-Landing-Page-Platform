import type { Metadata } from 'next';
import { BillingView } from '@/components/app/settings-billing-view';

export const metadata: Metadata = { title: 'Billing & plan' };

export default function BillingSettingsPage() {
  return <BillingView />;
}
