import { getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';
import PricingView from '@/components/PricingView';

export const revalidate = 300;

export const metadata = {
  title: 'Pricing - Affordable Plans for Remote Job Seekers in Nigeria',
  description: 'Simple pricing for verified dollar-paying remote jobs. Start free for 7 days, no credit card required. Pay in naira, get matched to real remote jobs that pay in USD, GBP or EUR.',
  alternates: { canonical: `${SITE_URL}/pricing` },
  openGraph: { title: 'VipRemota Pricing - Affordable Plans for Remote Job Seekers in Nigeria', description: 'Simple pricing for verified dollar-paying remote jobs. Start free for 7 days.', url: `${SITE_URL}/pricing`, type: 'website', images: [DEFAULT_OG_IMAGE] },
  twitter: { card: 'summary_large_image', title: 'VipRemota Pricing - Affordable Plans for Remote Job Seekers in Nigeria', description: 'Simple pricing for verified dollar-paying remote jobs. Start free for 7 days.', images: [DEFAULT_OG_IMAGE.url] },
};

export default async function PricingPage() {
  const data = await getSiteSettings();
  return <PricingView initialSettings={data?.settings || null} />;
}
