import { SITE_URL } from '@/lib/api';

// Live site - allow full crawling except authenticated/private areas. The
// real indexing control is the `robots` metadata in layout.js and each
// page's own metadata; this file controls crawling, not indexing (a page
// linked from elsewhere can still appear in search results even if
// disallowed here, which is why both layers matter).
export default function robots() {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: ['/dashboard', '/admin', '/influencer-dashboard', '/cv-builder', '/onboarding', '/payment'] },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
