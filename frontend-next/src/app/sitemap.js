import { getPublishedPosts, getJobs, SITE_URL } from '@/lib/api';

export const revalidate = 3600;

export default async function sitemap() {
  const staticRoutes = ['', '/blog', '/jobs', '/pricing', '/partners', '/faq', '/login', '/register'].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
    changeFrequency: path === '' || path === '/blog' || path === '/jobs' ? 'daily' : 'weekly',
    priority: path === '' ? 1 : 0.8,
  }));

  const posts = await getPublishedPosts({ limit: 200 });
  const postRoutes = posts.map((p) => ({
    url: `${SITE_URL}/blog/${p.slug}`,
    lastModified: p.updated_at || p.published_at,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  // Each active job gets its own crawlable URL via /jobs/share/[id] (the
  // same teaser page used for LinkedIn's "External apply" link) - listing
  // them here is what lets Google actually discover and index individual
  // job postings, rather than relying on it stumbling onto a link from
  // elsewhere. Capped at 1000 (the API's own max limit per request).
  const jobs = await getJobs({ limit: 1000 });
  const jobRoutes = jobs.map((j) => ({
    url: `${SITE_URL}/jobs/share/${j.id}`,
    lastModified: j.posted_date || j.created_at || new Date(),
    changeFrequency: 'weekly',
    priority: 0.6,
  }));

  return [...staticRoutes, ...postRoutes, ...jobRoutes];
}
