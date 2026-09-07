import { Suspense } from 'react';
import LoginView from '@/components/LoginView';
import { getSiteSettings } from '@/lib/api';

export const revalidate = 300;

export const metadata = {
  title: 'Login · VipRemota',
  robots: { index: false, follow: true }, // auth pages have no SEO value - keep them out of the index
};

// LoginView reads useSearchParams() (magic_token, redirect) - that opts the
// component into client-side rendering, which Next requires a Suspense
// boundary around to avoid de-opting the whole route at build time.
export default async function LoginPage() {
  const data = await getSiteSettings();
  return (
    <Suspense fallback={null}>
      <LoginView initialSettings={data?.settings || null} />
    </Suspense>
  );
}
