import TermsPrivacyView from '@/components/TermsPrivacyView';
import { getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Privacy Policy · VipRemota',
  description: 'Learn how VipRemota collects, uses, and protects your personal data on our remote job matching platform.',
  alternates: { canonical: `${SITE_URL}/privacy` },
  openGraph: {
    title: 'Privacy Policy · VipRemota',
    description: 'Learn how VipRemota collects, uses, and protects your personal data on our remote job matching platform.',
    url: `${SITE_URL}/privacy`,
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: { card: 'summary_large_image', title: 'Privacy Policy · VipRemota', description: 'Learn how VipRemota collects, uses, and protects your personal data on our remote job matching platform.', images: [DEFAULT_OG_IMAGE.url] },
};

export default async function PrivacyPage() {
  const data = await getSiteSettings();
  return <TermsPrivacyView initialTab="privacy" initialSettings={data?.settings || null} />;
}
