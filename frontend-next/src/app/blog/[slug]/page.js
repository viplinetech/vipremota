import { notFound } from 'next/navigation';
import { getPublishedPost, getSiteSettings, coverImageUrl, SITE_URL } from '@/lib/api';
import BlogPostView from '@/components/BlogPostView';

// ISR: re-fetched from the backend at most once every 5 minutes, so a new
// post or an edit shows up without a full redeploy.
export const revalidate = 300;

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) return {};

  const canonicalUrl = `${SITE_URL}/blog/${post.slug}`;
  const coverUrl = coverImageUrl(post.slug);

  return {
    title: `${post.title} · VipRemota Blog`,
    description: post.excerpt || '',
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: post.title,
      description: post.excerpt || '',
      url: canonicalUrl,
      type: 'article',
      images: [{ url: coverUrl }],
      publishedTime: post.published_at,
      modifiedTime: post.updated_at || post.published_at,
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.excerpt || '',
      images: [coverUrl],
    },
  };
}

export default async function BlogPostPage({ params }) {
  const { slug } = await params;
  const [post, settingsData] = await Promise.all([
    getPublishedPost(slug),
    getSiteSettings(),
  ]);
  if (!post) notFound();

  const canonicalUrl = `${SITE_URL}/blog/${post.slug}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.excerpt,
    image: coverImageUrl(post.slug),
    datePublished: post.published_at,
    dateModified: post.updated_at || post.published_at,
    author: { '@type': 'Organization', name: 'VipRemota' },
    publisher: { '@type': 'Organization', name: 'VipRemota', logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo512.png` } },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
  };

  return (
    <>
      {/* eslint-disable-next-line react/no-danger -- static JSON-LD we constructed above, not user input */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BlogPostView post={post} initialSettings={settingsData?.settings || null} />
    </>
  );
}
