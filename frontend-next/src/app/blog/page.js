import { getPublishedPosts, getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';
import BlogIndexView from '@/components/BlogIndexView';

export const revalidate = 300;

export const metadata = {
  title: 'Career Blog · VipRemota',
  description: 'Practical, no-fluff career advice for Nigerian and African remote job seekers: interview prep, CV tips, scam awareness, and real hiring trends from VipRemota.',
  alternates: { canonical: `${SITE_URL}/blog` },
  openGraph: {
    title: 'Career Blog · VipRemota',
    description: 'Practical, no-fluff career advice for Nigerian and African remote job seekers.',
    url: `${SITE_URL}/blog`,
    type: 'website',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: { card: 'summary_large_image', title: 'Career Blog · VipRemota', description: 'Practical, no-fluff career advice for Nigerian and African remote job seekers.', images: [DEFAULT_OG_IMAGE.url] },
};

export default async function BlogIndexPage() {
  const [posts, settingsData] = await Promise.all([
    getPublishedPosts({ limit: 30 }),
    getSiteSettings(),
  ]);
  return <BlogIndexView initialPosts={posts} initialSettings={settingsData?.settings || null} />;
}
