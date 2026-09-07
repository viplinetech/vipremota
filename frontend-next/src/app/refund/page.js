import TermsPrivacyView from '@/components/TermsPrivacyView';
import { getSiteSettings, SITE_URL } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Refund Policy · VipRemota',
  description: 'Understand when a refund may be issued for VipRemota subscription charges.',
  alternates: { canonical: `${SITE_URL}/refund` },
  openGraph: {
    title: 'Refund Policy · VipRemota',
    description: 'Understand when a refund may be issued for VipRemota subscription charges.',
    url: `${SITE_URL}/refund`,
  },
};

export default async function RefundPage() {
  const data = await getSiteSettings();
  return <TermsPrivacyView initialTab="refund" initialSettings={data?.settings || null} />;
}
