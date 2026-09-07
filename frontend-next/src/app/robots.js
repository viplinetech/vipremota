// Site-wide block while the site is not yet ready to be indexed - remove
// this override (restore the commented block below) when it's time to go
// live and let Google crawl it. The real guarantee against indexing is the
// `robots: 'noindex, nofollow'` metadata in layout.js below - a disallow
// rule here only stops crawling, it doesn't stop a URL that's linked from
// elsewhere from still showing up in search results.
export default function robots() {
  return {
    rules: [
      { userAgent: '*', disallow: '/' },
    ],
  };
}

// import { SITE_URL } from '@/lib/api';
//
// export default function robots() {
//   return {
//     rules: [
//       { userAgent: '*', allow: '/', disallow: ['/dashboard', '/admin', '/influencer-dashboard'] },
//     ],
//     sitemap: `${SITE_URL}/sitemap.xml`,
//   };
// }
