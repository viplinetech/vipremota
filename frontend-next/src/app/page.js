import LandingView from '@/components/LandingView';
import { getSiteSettings, SITE_URL } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'VipRemota - Dollar-Paying Remote Jobs for Nigerians',
  description: "Find verified remote jobs Nigeria. Work from home jobs. Online jobs pay USD. Legit remote work Africans. We remove location-restricted jobs, so you only see remote opportunities open to Nigerians.",
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: 'VipRemota - Dollar-Paying Remote Jobs for Nigerians',
    description: "Africa's verified remote job platform. Find dollar-paying remote jobs open to Nigerians, screened for scams.",
    url: SITE_URL,
    type: 'website',
  },
};

export default async function Home() {
  const data = await getSiteSettings();
  return <LandingView initialSettings={data?.settings || null} />;
}
