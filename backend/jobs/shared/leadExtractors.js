'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Job Lead Auto-Extraction Dispatcher
//
// Used by the admin "Publish Lead" action (routes/adminRoutes.js) to pull
// real structured job data (title/description/salary/employment type)
// straight from a lead's own domain, so an admin only has to confirm the
// real apply link, not retype the whole listing. Each source below has a
// public API/structured-data source already verified live in this codebase:
//
//   - remote.com   → schema.org JobPosting JSON-LD embedded in the page
//                     (jobs/fetchers/remoteCom.js extractJobPosting)
//   - jobs.ashbyhq.com → Ashby's public posting-api (same one shared/ashby.js
//                     and linkChecker.js already trust for fetching/checking)
//   - job-boards.greenhouse.io → Greenhouse's public boards-api single-job
//                     endpoint (same API fetchers/greenhouse.js already uses)
//   - japan-dev.com → schema.org JobPosting JSON-LD embedded in the page
//   - *.applytojob.com (JazzHR-hosted) → schema.org JobPosting JSON-LD -
//                     the URL path itself is the employer's own chosen
//                     application form (/apply/...), same trust tier as
//                     Ashby/Greenhouse, not gated like remote.com
//   - opentrain.ai → schema.org JobPosting JSON-LD
//
// GATED_SOURCES (remote.com, japan-dev.com, opentrain.ai): verified live
// this session that "Apply" on these stays in-platform rather than reaching
// the employer directly (japan-dev has no visible external apply link at
// all; opentrain's "Apply" link is a tracking redirect that lands back on
// another opentrain.ai page) - an admin should confirm the real destination
// before publishing from these, same caution as remote.com. Ashby,
// Greenhouse, and applytojob.com are NOT gated - each IS the employer's own
// chosen ATS, safe to trust as-is.
//
// Auto-extraction intentionally stops at these sources - each has a real
// public API/structured-data source to pull from. A lead from anywhere else
// still needs the manual screenshot batch importer.
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const cheerio = require('cheerio');
const { extractJobPosting: extractFromRemoteCom } = require('../fetchers/remoteCom');
const { extractJobPosting: extractFromRealWorkFromAnywhere } = require('../fetchers/realWorkFromAnywhere');

const TIMEOUT = 15000;
const HEADERS = { 'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)', 'Accept': 'application/json' };

const EMPLOYMENT_TYPE_MAP = {
  FULL_TIME: 'Full-time', FullTime: 'Full-time',
  PART_TIME: 'Part-time', PartTime: 'Part-time',
  CONTRACTOR: 'Contract', Contract: 'Contract', Temporary: 'Contract',
  Intern: 'Full-time', INTERN: 'Full-time',
};

const ASHBY_URL_RE      = /^https?:\/\/jobs\.ashbyhq\.com\/([^/]+)\/([0-9a-f-]{36})/i;
// Greenhouse serves the same public job board under two different
// subdomains depending on when/how the employer set it up - the newer
// job-boards.greenhouse.io and the older (still very common) plain
// boards.greenhouse.io (verified live via a real remote.io lead landing on
// this exact host). Both use the identical /{token}/jobs/{id} path shape
// and the same underlying boards-api, so one pattern covers both.
const GREENHOUSE_URL_RE = /^https?:\/\/(?:job-)?boards\.greenhouse\.io\/([^/]+)\/jobs\/(\d+)/i;

const extractFromAshby = async (url) => {
  const m = url.match(ASHBY_URL_RE);
  if (!m) throw new Error('Could not parse an Ashby board/job ID from this URL');
  const boardName = decodeURIComponent(m[1]);
  const apiUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardName)}?includeCompensation=true`;
  const res = await axios.get(apiUrl, { timeout: TIMEOUT, headers: HEADERS });
  const jobs = res.data?.jobs || [];
  const job = jobs.find(j => (j.jobUrl || '').includes(m[2]));
  if (!job) throw new Error('This job is no longer listed on Ashby (removed or filled)');

  const salaryText = job.compensation?.compensationTierSummary || job.compensation?.summaryComponents?.[0]?.summary || '';
  const rangeMatch = salaryText.match(/\$(\d[\d,.]*)\s*[kK]?\s*[-–—]\s*\$?(\d[\d,.]*)\s*[kK]?/);

  return {
    title:           job.title || '',
    company:         boardName.replace(/-/g, ' '),
    description:     job.descriptionHtml || job.descriptionPlain || '',
    employment_type: EMPLOYMENT_TYPE_MAP[job.employmentType] || 'Full-time',
    salary_min:      rangeMatch ? Number(rangeMatch[1].replace(/,/g, '')) : 0,
    salary_max:      rangeMatch ? Number(rangeMatch[2].replace(/,/g, '')) : 0,
    salary_currency: 'USD',
    posted_date:     job.publishedAt || new Date().toISOString(),
    logo:            null,
  };
};

const extractFromGreenhouse = async (url) => {
  const m = url.match(GREENHOUSE_URL_RE);
  if (!m) throw new Error('Could not parse a Greenhouse company/job ID from this URL');
  const [, token, jobId] = m;
  const apiUrl = `https://boards-api.greenhouse.io/v1/boards/${token}/jobs/${jobId}`;
  const res = await axios.get(apiUrl, { params: { content: 'true' }, timeout: TIMEOUT, headers: HEADERS });
  const job = res.data;
  if (!job || !job.title) throw new Error('This job is no longer listed on Greenhouse (removed or filled)');

  return {
    title:           job.title || '',
    company:         job.company_name || token.replace(/-/g, ' '),
    description:     job.content || '',
    employment_type: 'Full-time', // Greenhouse's job API doesn't expose a structured employment-type field
    salary_min:      0,
    salary_max:      0,
    salary_currency: 'USD',
    posted_date:     job.updated_at || new Date().toISOString(),
    logo:            job.company?.logo_url || null,
  };
};

// Generic extractor for any site that embeds a standard schema.org
// JobPosting JSON-LD block directly on the job's own page (japan-dev.com,
// applytojob.com, opentrain.ai all do this) - fetches the page fresh and
// pulls title/description/salary/employment type/posted date straight from
// that block, same technique remote.com's own extractor uses.
const extractFromJsonLd = async (url, fallbackCompanyFromHost) => {
  const res = await axios.get(url, {
    timeout: TIMEOUT,
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36', 'Accept': 'text/html' },
  });
  const $ = cheerio.load(res.data);

  let job = null;
  $('script[type="application/ld+json"]').each((i, el) => {
    if (job) return;
    try { const j = JSON.parse($(el).html()); if (j['@type'] === 'JobPosting') job = j; } catch { /* not this block */ }
  });
  if (!job) throw new Error('No structured job data found on that page - it may have been removed or the page format changed');

  const salary = job.baseSalary?.value || {};
  return {
    title:           job.title || '',
    company:         job.hiringOrganization?.name || fallbackCompanyFromHost || '',
    description:     job.description || '',
    employment_type: EMPLOYMENT_TYPE_MAP[Array.isArray(job.employmentType) ? job.employmentType[0] : job.employmentType] || 'Full-time',
    salary_min:      salary.minValue || 0,
    salary_max:      salary.maxValue || 0,
    salary_currency: job.baseSalary?.currency || 'USD',
    posted_date:     job.datePosted || new Date().toISOString(),
    logo:            job.hiringOrganization?.logo || null,
  };
};

const APPLYTOJOB_RE = /^https?:\/\/([^./]+)\.applytojob\.com\//i;

// Returns { source, data } or throws if the URL's domain isn't one of the
// supported auto-extraction sources.
const extractLeadJobData = async (url) => {
  const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();

  if (host === 'remote.com') return { source: 'remote_com', data: await extractFromRemoteCom(url) };
  if (host === 'realworkfromanywhere.com') return { source: 'real_work_from_anywhere', data: await extractFromRealWorkFromAnywhere(url) };
  if (host === 'jobs.ashbyhq.com') return { source: 'ashby', data: await extractFromAshby(url) };
  if (host === 'job-boards.greenhouse.io' || host === 'boards.greenhouse.io') return { source: 'greenhouse', data: await extractFromGreenhouse(url) };
  if (host === 'japan-dev.com') return { source: 'japan_dev', data: await extractFromJsonLd(url) };
  if (host === 'opentrain.ai') return { source: 'opentrain', data: await extractFromJsonLd(url) };
  if (APPLYTOJOB_RE.test(url)) {
    const m = url.match(APPLYTOJOB_RE);
    return { source: 'applytojob', data: await extractFromJsonLd(url, m[1].replace(/-/g, ' ')) };
  }

  throw new Error(`Auto-extraction isn't supported for ${host} yet. Use the Post Jobs (screenshot) importer instead.`);
};

const AUTO_EXTRACT_HOSTS = ['remote.com', 'realworkfromanywhere.com', 'jobs.ashbyhq.com', 'job-boards.greenhouse.io', 'boards.greenhouse.io', 'japan-dev.com', 'opentrain.ai'];

const isAutoExtractSupported = (url) => {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    return AUTO_EXTRACT_HOSTS.includes(host) || APPLYTOJOB_RE.test(url);
  } catch {
    return false;
  }
};

// Domains where "apply" doesn't reliably reach the employer directly -
// an admin should confirm the real destination before publishing. See the
// GATED_SOURCES note in the file header.
const GATED_HOSTS = ['remote.com', 'realworkfromanywhere.com', 'japan-dev.com', 'opentrain.ai'];

const isGatedSource = (url) => {
  try {
    return GATED_HOSTS.includes(new URL(url).hostname.replace(/^www\./, '').toLowerCase());
  } catch {
    return false;
  }
};

module.exports = { extractLeadJobData, isAutoExtractSupported, isGatedSource };
