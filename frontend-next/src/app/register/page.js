import { Suspense } from 'react';
import RegisterView from '@/components/RegisterView';
import { getSiteSettings, SITE_URL } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Create Your Free Account · VipRemota',
  description: 'Join VipRemota free. No credit card required. Find verified remote jobs that pay in USD.',
  alternates: { canonical: `${SITE_URL}/register` },
};

export default async function RegisterPage() {
  const data = await getSiteSettings();
  return (
    <Suspense fallback={null}>
      <RegisterView initialSettings={data?.settings || null} />
    </Suspense>
  );
}
