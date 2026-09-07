import { getPublishedPosts, SITE_URL } from '@/lib/api';

export const revalidate = 3600;

export default async function sitemap() {
  const staticRoutes = ['', '/blog', '/jobs', '/pricing', '/faq', '/login', '/register'].map((path) => ({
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

  // Individual jobs don't have their own URL yet - JobListingsPage opens
  // job detail in a modal rather than a route. Add job routes here if that
  // ever changes to a real /jobs/[id] page.

  return [...staticRoutes, ...postRoutes];
}
