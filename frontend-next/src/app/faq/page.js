import { getSiteSettings, getGeneratedFaqCategories, getPlanLimits, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/api';
import FaqView from '@/components/FaqView';

export const revalidate = 600;

export const metadata = {
  title: 'FAQ & Support · VipRemota',
  description: 'Answers to common questions about VipRemota: free trial, pricing, verified jobs, scam protection, and how to get support.',
  alternates: { canonical: `${SITE_URL}/faq` },
  openGraph: {
    title: 'FAQ & Support · VipRemota',
    description: 'Answers to common questions about VipRemota.',
    url: `${SITE_URL}/faq`,
    type: 'website',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: { card: 'summary_large_image', title: 'FAQ & Support · VipRemota', description: 'Answers to common questions about VipRemota.', images: [DEFAULT_OG_IMAGE.url] },
};

// Resolves the same {trialDays}/{basicCv}/{proCl}/etc. placeholders admins
// can type into pricing-page copy, so a manually-written FAQ answer can
// reference real live limits instead of a number that drifts out of sync.
const fillFaqTemplate = (str, trialDays, planLimits) => {
  if (typeof str !== 'string') return str;
  return str
    .replace(/\{trialDays\}/g, trialDays)
    .replace(/\{basicCv\}/g, planLimits?.basic?.cv ?? 'N/A')
    .replace(/\{basicCl\}/g, planLimits?.basic?.coverletter ?? 'N/A')
    .replace(/\{proCv\}/g, planLimits?.pro?.cv ?? 'N/A')
    .replace(/\{proCl\}/g, planLimits?.pro?.coverletter ?? 'N/A')
    .replace(/\{eliteCv\}/g, planLimits?.elite?.cv ?? 'N/A')
    .replace(/\{eliteCl\}/g, planLimits?.elite?.coverletter ?? 'N/A');
};

export default async function FaqPage() {
  let [settingsData, categories, planLimits] = await Promise.all([
    getSiteSettings(),
    getGeneratedFaqCategories(),
    getPlanLimits(),
  ]);

  const trialDays = settingsData?.settings?.trial_days || '7';
  const fill = (f) => ({ ...f, a: fillFaqTemplate(f.a, trialDays, planLimits) });

  let manualFaqs = [];
  const raw = settingsData?.settings?.faqs_json;
  if (raw) {
    try { manualFaqs = (Array.isArray(raw) ? raw : JSON.parse(raw)).filter(f => f.active !== false).map(fill); } catch {}
  }
  categories = categories.map(c => ({ ...c, faqs: (c.faqs || []).map(fill) }));

  // FAQPage structured data - real rich-snippet eligibility in Google search
  // results, something the CRA version never had since this content only
  // ever existed client-side after mount.
  const allQA = [...manualFaqs, ...categories.flatMap(c => c.faqs || [])];
  const jsonLd = allQA.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: allQA.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  } : null;

  return (
    <>
      {jsonLd && (
        // eslint-disable-next-line react/no-danger -- static JSON-LD constructed above from trusted admin/backend data
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      )}
      <FaqView initialManualFaqs={manualFaqs} initialCategories={categories} initialSettings={settingsData?.settings || null} />
    </>
  );
}
