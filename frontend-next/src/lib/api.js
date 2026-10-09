// Server-side data fetchers used by generateMetadata() and page components.
// All hit the exact same Express endpoints the CRA app already uses - no
// backend changes needed for this migration.

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.vipremota.com';

// Shared default share-card image. Next.js does NOT deep-merge `openGraph`/
// `twitter` objects across the layout -> page tree - a page that defines its
// own `openGraph` block replaces the root layout's entirely, images included
// (confirmed live: every page below had its own openGraph override, so none
// of them were actually inheriting the root layout's image). So every page
// that sets its own openGraph/twitter block must spread this in explicitly.
export const DEFAULT_OG_IMAGE = { url: '/og-image.png', width: 1200, height: 630, alt: 'VipRemota - Remote Jobs That Actually Hire Nigerians' };

// revalidate: seconds until Next.js will refetch this in the background
// (ISR). null falls back to Next's default (no caching directive sent).
async function fetchJson(path, { revalidate } = {}) {
  try {
    const res = await fetch(`${API_URL}${path}`, revalidate != null ? { next: { revalidate } } : { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export const getSiteSettings = () => fetchJson('/api/settings', { revalidate: 300 });

export const getPublishedPost = (slug) => fetchJson(`/api/blog/${slug}`, { revalidate: 300 }).then(d => d?.post || null);

export const getPublishedPosts = (params = {}) => {
  const qs = new URLSearchParams({ limit: 30, ...params }).toString();
  return fetchJson(`/api/blog?${qs}`, { revalidate: 300 }).then(d => d?.posts || []);
};

export const getJobs = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return fetchJson(`/api/jobs${qs ? `?${qs}` : ''}`, { revalidate: 120 }).then(d => d?.jobs || []);
};

export const getJobById = (id) => fetchJson(`/api/jobs/${id}`, { revalidate: 300 }).then(d => d?.job || null);

export const coverImageUrl = (slug) => `${API_URL}/api/blog/${slug}/cover.png`;

export const getGeneratedFaqCategories = () => fetchJson('/api/faq/generated', { revalidate: 600 }).then(d => d?.categories || []);

export const getPlanLimits = () => fetchJson('/api/cv/plan-limits', { revalidate: 300 }).then(d => d?.limits || null);
