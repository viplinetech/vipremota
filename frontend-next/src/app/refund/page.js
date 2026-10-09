import TermsPrivacyView from '@/components/TermsPrivacyView';
import { getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Refund Policy · VipRemota',
  description: 'Understand when a refund may be issued for VipRemota subscription charges.',
  alternates: { canonical: `${SITE_URL}/refund` },
  openGraph: {
    title: 'Refund Policy · VipRemota',
    description: 'Understand when a refund may be issued for VipRemota subscription charges.',
    url: `${SITE_URL}/refund`,
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: { card: 'summary_large_image', title: 'Refund Policy · VipRemota', description: 'Understand when a refund may be issued for VipRemota subscription charges.', images: [DEFAULT_OG_IMAGE.url] },
};

export default async function RefundPage() {
  const data = await getSiteSettings();
  return <TermsPrivacyView initialTab="refund" initialSettings={data?.settings || null} />;
}
