import { getSiteSettings, SITE_URL } from '@/lib/api';
import PricingView from '@/components/PricingView';

export const revalidate = 300;

export const metadata = {
  title: 'Pricing · VipRemota',
  description: 'Simple pricing for verified remote jobs. Start free for 7 days, no credit card required. Pay in naira, earn in dollars.',
  alternates: { canonical: `${SITE_URL}/pricing` },
  openGraph: { title: 'Pricing · VipRemota', description: 'Simple pricing for verified remote jobs.', url: `${SITE_URL}/pricing`, type: 'website' },
};

export default async function PricingPage() {
  const data = await getSiteSettings();
  return <PricingView initialSettings={data?.settings || null} />;
}
