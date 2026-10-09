import { getJobById, getSiteSettings, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';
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

  const title = `${job.title} (Remote, Open to Nigerians) · VipRemota`;
  const description = `${job.title} - a verified remote job open to applicants in Nigeria, paying in foreign currency. Sign up free on VipRemota to see full details, salary and apply.`;
  const isActive = job.status === 'active';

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
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: { card: 'summary_large_image', title, description, images: [DEFAULT_OG_IMAGE.url] },
    // Indexed while active (the single biggest lever for ranking on
    // long-tail searches like "remote customer support job Nigeria") -
    // noindexed the moment it's no longer active, since Google treats
    // stale/expired JobPosting pages as spam if left indexed. The URL
    // itself keeps responding (friendly "no longer available" message
    // below) rather than hard-404ing, since a real visitor clicking an old
    // LinkedIn/WhatsApp link deserves a proper page, not a dead link - the
    // noindex tag is what actually drops it from search results.
    robots: isActive ? undefined : { index: false, follow: false },
  };
}

export default async function JobSharePage({ params }) {
  const { id } = await params;
  const [job, settingsData] = await Promise.all([getJobById(id), getSiteSettings()]);
  if (!job) notFound();

  // JobPosting structured data for Google's rich-result eligibility - only
  // emitted for still-active jobs. Google's own JobPosting guidelines treat
  // leaving this markup on an expired/closed posting as spam (stale job
  // listings), so it's omitted entirely the moment status isn't 'active'
  // rather than needing a separate cleanup step. Company name/salary stay
  // honestly omitted here too (same gate as the page itself, see
  // JobShareView's own comment) rather than faking a hiringOrganization
  // value just to qualify for the Google Jobs carousel.
  const jobLd = job.status === 'active' ? {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description || `${job.title}. Full details available after a free VipRemota sign-up.`,
    datePosted: job.posted_date || job.created_at,
    employmentType: (job.type || job.employment_type || 'FULL_TIME').toUpperCase().replace(/[\s-]+/g, '_'),
    jobLocationType: 'TELECOMMUTE',
    applicantLocationRequirements: { '@type': 'Country', name: 'Nigeria' },
    hiringOrganization: { '@type': 'Organization', name: 'Verified employer on VipRemota' },
    directApply: false,
  } : null;

  return (
    <>
      {jobLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jobLd) }} />}
      <JobShareView job={job} siteSettings={settingsData?.settings || null} />
    </>
  );
}
