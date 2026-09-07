import TermsPrivacyView from '@/components/TermsPrivacyView';
import { getSiteSettings, SITE_URL } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Terms of Service · VipRemota',
  description: 'Read the VipRemota Terms of Service governing use of our remote job matching platform for African professionals.',
  alternates: { canonical: `${SITE_URL}/terms` },
  openGraph: {
    title: 'Terms of Service · VipRemota',
    description: 'Read the VipRemota Terms of Service governing use of our remote job matching platform for African professionals.',
    url: `${SITE_URL}/terms`,
  },
};

export default async function TermsPage() {
  const data = await getSiteSettings();
  return <TermsPrivacyView initialTab="terms" initialSettings={data?.settings || null} />;
}
