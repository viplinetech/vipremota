'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Public Job Feed (no auth, built for external automation e.g. Make)
//
// GET /api/public/jobs  — JSON
// GET /feed/jobs         — RSS 2.0 XML
//
// NOT mounted at /api/jobs — that path already exists (routes/jobRoutes.js,
// GET /) and powers the live site's own job browser with pagination and
// free-tier redaction. Reusing it here would collide with real traffic.
//
// application_url is VipRemota's own /jobs/share/{id} teaser page, NOT the
// real external apply_link. The real apply link is deliberately hidden from
// anyone who isn't signed in (see utils/planUtils.js redactJobsForFreeTier,
// which strips apply_link/company for free-tier requests) — that's the core
// mechanic driving signups across the whole platform. A public, no-auth feed
// returning the raw apply_link would let anyone scrape every job's real
// application destination with zero signup, bypassing that funnel entirely.
// Routing through the share page instead means every click from Make's
// output still has to sign up on VipRemota to actually apply, same as any
// other job seeker.
// ─────────────────────────────────────────────────────────────────────────────

const express  = require('express');
const router   = express.Router();
const supabase = require('../config/db');

const SITE_URL = process.env.SITE_URL || 'https://vipremota.com';
const DEFAULT_LIMIT = 10;
const MAX_LIMIT      = 100; // public, unauthenticated — keep a sane ceiling

const fetchLatestJobs = async (limit) => {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, title, company, salary_display, salary_min, salary_max, salary_currency, category, created_at')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
};

const formatSalary = (job) => {
  if (job.salary_display) return job.salary_display;
  if (Number(job.salary_min) > 0) {
    const cur = job.salary_currency || 'USD';
    return job.salary_max && Number(job.salary_max) !== Number(job.salary_min)
      ? `${cur} ${Number(job.salary_min).toLocaleString()}-${Number(job.salary_max).toLocaleString()}/mo`
      : `${cur} ${Number(job.salary_min).toLocaleString()}/mo`;
  }
  return 'Not specified';
};

// post_text — ready to drop straight into Buffer's "text" field for an
// X/LinkedIn auto-post with no further formatting in Make: job title on its
// own line, salary + category on the second line, application URL as the
// last line. No hashtags/hooks added here (that's the richer AI-written
// version in utils/jobSocialPost.js, used by the admin dashboard) - this is
// deliberately plain and literal so Buffer posts exactly these 3 lines.
const buildPostText = (job_title, salary, job_category, application_url) =>
  `${job_title}\n${salary} • ${job_category}\n${application_url}`;

const toPublicShape = (job) => {
  const job_title       = job.title;
  const company_name    = job.company || 'Confidential';
  const salary          = formatSalary(job);
  const job_category    = job.category || 'Uncategorized';
  const application_url = `${SITE_URL}/jobs/share/${job.id}`;
  const date_added       = job.created_at;

  return {
    job_title, company_name, salary, job_category, application_url, date_added,
    post_text: buildPostText(job_title, salary, job_category, application_url),
  };
};

// GET /api/public/jobs?limit=N — JSON, no auth
router.get('/jobs', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    const jobs = await fetchLatestJobs(limit);
    res.json({ success: true, count: jobs.length, jobs: jobs.map(toPublicShape) });
  } catch (err) {
    console.error('[public/jobs] error:', err.message);
    res.status(500).json({ success: false, message: 'Could not fetch jobs' });
  }
});

const escapeXml = (str = '') => String(str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// GET /feed/jobs?limit=N — RSS 2.0, no auth. Mounted separately (not under
// /api) directly in index.js, per the requested /feed/jobs path.
const feedRouter = express.Router();
feedRouter.get('/jobs', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    const jobs = await fetchLatestJobs(limit);

    const items = jobs.map(job => {
      const p = toPublicShape(job);
      return `    <item>
      <title>${escapeXml(p.job_title)} at ${escapeXml(p.company_name)}</title>
      <link>${escapeXml(p.application_url)}</link>
      <guid isPermaLink="true">${escapeXml(p.application_url)}</guid>
      <pubDate>${new Date(p.date_added).toUTCString()}</pubDate>
      <category>${escapeXml(p.job_category)}</category>
      <description>${escapeXml(`${p.company_name} is hiring a ${p.job_title}. Salary: ${p.salary}. Category: ${p.job_category}.`)}</description>
    </item>`;
    }).join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>VipRemota Job Listings</title>
    <link>${SITE_URL}</link>
    <description>Latest verified remote jobs open to Nigerians, from VipRemota.</description>
    <language>en-ng</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`;

    res.set('Content-Type', 'application/rss+xml; charset=utf-8');
    res.send(xml);
  } catch (err) {
    console.error('[feed/jobs] error:', err.message);
    res.status(500).send('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Error</title></channel></rss>');
  }
});

module.exports = { publicJobsRouter: router, feedRouter };
