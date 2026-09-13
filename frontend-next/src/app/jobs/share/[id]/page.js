import { getJobById, getSiteSettings, SITE_URL } from '@/lib/api';
import JobShareView from '@/components/JobShareView';
import { notFound } from 'next/navigation';

// Public, no-login-required teaser page for sharing a single job outside
// the platform (LinkedIn "External apply" links, etc.) - deliberately shows
// only the job title and its high-level attributes (category, type,
// remote/location), never the hiring company, salary, or apply link. The
// full posting stays behind sign-up, same as the rest of the free tier.
export async function generateMetadata({ params }) {
  const { id } = await params;
  const job = await getJobById(id);
  if (!job) return { title: 'Job Not Found · VipRemota' };

  const title = `${job.title} (Remote) · VipRemota`;
  const description = `New remote job on VipRemota: ${job.title}. Sign up free to see full details, salary and apply.`;

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/jobs/share/${id}` },
    // These are what LinkedIn (and Twitter/Facebook) actually read to build
    // the link preview card when this URL is pasted into a post - without
    // them, the platform falls back to generic site-wide metadata instead
    // of this specific job's title.
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/jobs/share/${id}`,
      type: 'website',
    },
    twitter: { card: 'summary', title, description },
    robots: { index: false, follow: false }, // teaser page, not meant to rank on its own
  };
}

export default async function JobSharePage({ params }) {
  const { id } = await params;
  const [job, settingsData] = await Promise.all([getJobById(id), getSiteSettings()]);
  if (!job) notFound();

  return <JobShareView job={job} siteSettings={settingsData?.settings || null} />;
}
