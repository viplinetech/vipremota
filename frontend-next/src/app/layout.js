import { cookies } from 'next/headers';
import { ThemeProvider } from '@/context/ThemeContext';
import MaintenanceGate from '@/components/MaintenanceGate';
import PwaRegister from '@/components/PwaRegister';
import { InstallPrompt } from '@/components/PwaPrompts';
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
  // social_twitter is saved as a full profile URL (e.g. https://x.com/vipremota)
  // — twitter:site wants the bare @handle, so this pulls it back out rather
  // than hardcoding the handle a second time in two different formats.
  const twitterHandleMatch = (settings.social_twitter || '').match(/(?:x|twitter)\.com\/([^/?#]+)/i);
  const twitterSite = twitterHandleMatch ? `@${twitterHandleMatch[1]}` : undefined;

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: 'VipRemota - Remote Jobs for Nigerians That Pay in Dollars (USD, GBP, EUR)',
      template: '%s | VipRemota',
    },
    description: "Find real remote jobs in Nigeria that actually accept Nigerian applicants and pay in USD, GBP or EUR. Every listing on VipRemota is verified and screened for scams, no relocation, no local-only roles, just legitimate work from home jobs for Nigerians and across Africa.",
    keywords: [
      'remote jobs Nigeria', 'remote jobs for Nigerians', 'work from home jobs Nigeria',
      'online jobs that pay in dollars', 'international remote jobs Nigeria',
      'USD paying jobs Nigeria', 'legit remote jobs Africa', 'remote work Nigeria',
      'virtual assistant jobs Nigeria', 'foreign remote jobs for Nigerians',
      'remote jobs that accept Nigerians', 'work from home Nigeria no experience',
      'dollar paying jobs Nigeria', 'remote customer service jobs Nigeria',
      'freelance remote jobs Nigeria',
    ],
    robots: {
      index: true, follow: true,
      googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    },
    openGraph: {
      siteName: 'VipRemota', type: 'website', locale: 'en_NG',
      url: SITE_URL,
      title: 'VipRemota - Dollar-Paying Remote Jobs for Nigerians',
      description: 'Free ATS CV Builder and verified international remote jobs that pay in USD. No scams, no local-only roles.',
      images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'VipRemota - Remote Jobs That Actually Hire Nigerians' }],
    },
    twitter: {
      card: 'summary_large_image',
      site: twitterSite,
      title: 'VipRemota - Dollar-Paying Remote Jobs for Nigerians',
      description: 'Free ATS CV Builder and verified international remote jobs that pay in USD.',
      images: ['/og-image.png'],
    },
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
  const cookieTheme = cookieStore.get('vr-theme')?.value || null;
  // A returning visitor's own saved choice (the cookie) always wins. A
  // brand-new visitor with no cookie yet gets whatever the admin has set
  // as the site's default (site_settings.default_theme), falling back to
  // 'light' if that's never been configured - see ThemeContext.jsx for why
  // light is the sane fallback (most job-board-adjacent sites default
  // light, and it reads outdoors on mobile far better than dark does).
  let initialTheme = cookieTheme;
  if (!initialTheme) {
    const data = await getSiteSettings().catch(() => null);
    initialTheme = data?.settings?.default_theme || 'light';
  }

  return (
    <html lang="en">
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
      </head>
      <body>
        <ThemeProvider initialTheme={initialTheme}>
          <MaintenanceGate>{children}</MaintenanceGate>
          <PwaRegister />
          <InstallPrompt />
          <TrafficTracker />
        </ThemeProvider>
      </body>
    </html>
  );
}
