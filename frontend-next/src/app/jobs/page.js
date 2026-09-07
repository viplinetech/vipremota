import JobsView from '@/components/JobsView';
import { getSiteSettings, SITE_URL } from '@/lib/api';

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
  },
};

export default async function JobsPage() {
  const data = await getSiteSettings();
  return <JobsView initialSettings={data?.settings || null} />;
}
