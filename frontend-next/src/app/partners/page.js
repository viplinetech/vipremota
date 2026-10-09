import PartnersView from '@/components/PartnersView';
import { getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Become a VipRemota Partner - Earn Commission Promoting Remote Jobs',
  description: 'Partner with VipRemota and earn real commission helping Nigerians find verified remote jobs that pay in USD, GBP or EUR. Transparent payouts, a personal coupon code, and a signup bonus for your audience.',
  alternates: { canonical: `${SITE_URL}/partners` },
  openGraph: {
    title: 'Become a VipRemota Partner',
    description: 'Earn real commission helping Nigerians find verified remote jobs that pay in foreign currency.',
    url: `${SITE_URL}/partners`,
    type: 'website',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: { card: 'summary_large_image', title: 'Become a VipRemota Partner', description: 'Earn real commission helping Nigerians find verified remote jobs that pay in foreign currency.', images: [DEFAULT_OG_IMAGE.url] },
};

export default async function PartnersPage() {
  const data = await getSiteSettings();
  return <PartnersView siteSettings={data?.settings || null} />;
}
