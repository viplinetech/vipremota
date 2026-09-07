import ForgotPasswordView from '@/components/ForgotPasswordView';
import { getSiteSettings } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Forgot Password · VipRemota',
  robots: { index: false, follow: true },
};

export default async function ForgotPasswordPage() {
  const data = await getSiteSettings();
  return <ForgotPasswordView initialSettings={data?.settings || null} />;
}
