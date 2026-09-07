import { Suspense } from 'react';
import ResetPasswordView from '@/components/ResetPasswordView';
import { getSiteSettings } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Reset Password · VipRemota',
  robots: { index: false, follow: true },
};

export default async function ResetPasswordPage() {
  const data = await getSiteSettings();
  return (
    <Suspense fallback={null}>
      <ResetPasswordView initialSettings={data?.settings || null} />
    </Suspense>
  );
}
