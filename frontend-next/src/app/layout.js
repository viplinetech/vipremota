import { cookies } from 'next/headers';
import { ThemeProvider } from '@/context/ThemeContext';
import MaintenanceGate from '@/components/MaintenanceGate';
import PwaRegister from '@/components/PwaRegister';
import { UpdateToast, InstallPrompt } from '@/components/PwaPrompts';
import TrafficTracker from '@/components/TrafficTracker';
import { SITE_URL, getSiteSettings } from '@/lib/api';
import './globals.css';

// Dynamic, not a static export - favicon_url/app_icon_url were hardcoded
// to the build's own /favicon.ico and /logo192.png, so an admin-uploaded
// favicon never showed anywhere on this app, same class of bug as the
// CRA dashboards' logo before that was fixed. CRA can swap its favicon
// client-side after the page loads (see applyBrandAssets.js), but a
// server component's metadata has no equivalent client-side hook, so this
// needs to be resolved before the page ever renders.
export async function generateMetadata() {
  const data = await getSiteSettings().catch(() => null);
  const settings = data?.settings || {};
  const faviconUrl = settings.favicon_url || '/favicon.ico';
  const appIconUrl = settings.app_icon_url || '/logo192.png';

  return {
    metadataBase: new URL(SITE_URL),
    title: { default: 'VipRemota - Verified Remote Jobs for Nigerians', template: '%s' },
    description: "Africa's verified remote job platform. Find dollar-paying remote jobs open to Nigerians, screened for scams.",
    // TEMPORARY: site-wide noindex while the site isn't ready to go live.
    // This is the real block (robots.txt disallow alone doesn't guarantee a
    // linked URL stays out of search results) - remove this line, and revert
    // robots.js, when it's time to let Google index the site.
    robots: { index: false, follow: false },
    openGraph: { siteName: 'VipRemota', type: 'website' },
    twitter: { card: 'summary_large_image' },
    icons: {
      icon: [{ url: faviconUrl }, { url: appIconUrl, sizes: '192x192', type: 'image/png' }],
      apple: [{ url: appIconUrl, sizes: '192x192', type: 'image/png' }],
    },
    appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'VipRemota' },
    other: { 'mobile-web-app-capable': 'yes' },
  };
}

export const viewport = {
  themeColor: '#3B82F6',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  minimumScale: 1,
  userScalable: false,
};

// Reading the theme from a cookie (rather than only localStorage) lets the
// server render the correct colors in the very first response - a plain
// host-only cookie like this isn't scoped by port, so it's shared between
// this app and the CRA app (frontend/src/context/ThemeContext.js writes
// the same 'vr-theme' cookie) even on different localhost ports in dev.
// Trade-off: reading cookies() opts every page under this layout into
// per-request dynamic rendering, so the static/ISR generation those pages
// otherwise use for speed no longer applies to the initial HTML shell.
export default async function RootLayout({ children }) {
  const cookieStore = await cookies();
  const initialTheme = cookieStore.get('vr-theme')?.value || null;

  return (
    <html lang="en">
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
      </head>
      <body>
        <ThemeProvider initialTheme={initialTheme}>
          <MaintenanceGate>{children}</MaintenanceGate>
          <PwaRegister />
          <UpdateToast />
          <InstallPrompt />
          <TrafficTracker />
        </ThemeProvider>
      </body>
    </html>
  );
}
