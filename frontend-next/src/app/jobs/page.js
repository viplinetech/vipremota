import JobsView from '@/components/JobsView';
import { getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Browse Remote Jobs · VipRemota',
  description: 'Remote jobs verified for Africa. Browse dollar-paying remote jobs open to Nigerians, screened for scams, updated daily.',
  alternates: { canonical: `${SITE_URL}/jobs` },
  openGraph: {
    title: 'Browse Remote Jobs · VipRemota',
    description: 'Remote jobs verified for Africa, paying in USD or foreign currency.',
    url: `${SITE_URL}/jobs`,
    type: 'website',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: { card: 'summary_large_image', title: 'Browse Remote Jobs · VipRemota', description: 'Remote jobs verified for Africa, paying in USD or foreign currency.', images: [DEFAULT_OG_IMAGE.url] },
};

export default async function JobsPage() {
  const data = await getSiteSettings();
  return <JobsView initialSettings={data?.settings || null} />;
}
