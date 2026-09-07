'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — RealWorkFromAnywhere.com LEADS Fetcher
//
// Source:  https://www.realworkfromanywhere.com/job (a job board whose entire
//          premise is "every listing is truly location-independent")
// Type:    Lead generation only - NOT a normal job-import fetcher. Same model
//          as jobs/fetchers/remoteCom.js and jobs/fetchers/jsearchIndeed.js:
//          writes to job_leads for manual admin review, never inserts into
//          the jobs table.
//
// WHY THIS ISN'T A NORMAL AUTO-IMPORT FETCHER:
//   Verified live this session: every job page embeds a schema.org JobPosting
//   JSON-LD block with "directApply": "False" (same field the exact same
//   value remote.com's own listings carry), and the real "Apply" link is
//   server-rendered in the HTML rather than resolved by client-side JS - but
//   it is NOT always the employer's own ATS. Some jobs link straight to a
//   real per-employer ATS (jobs.ashbyhq.com, job-boards.greenhouse.io,
//   *.applytojob.com, or the company's own careers page) - those are safe.
//   Others (e.g. one sampled listing posted through a recruiting agency)
//   link to a generic agency landing page instead of a real per-job
//   application form. There's no reliable way to tell the two apart from the
//   page alone, so - same as remote.com - an admin needs to click through
//   and confirm the real destination before a job is published.
//
// WHY HTML PARSING (no documented public API):
//   Listing cards and each job's schema.org JobPosting JSON-LD are
//   server-rendered directly into the HTML - legitimate parsing of a
//   publicly served page, no login, no paywall, no bot-block being evaded.
//
// LOCATION FILTER - NONE NEEDED:
//   Unlike remote.com (a general job board where only some listings are
//   tagged "Anywhere"), this entire site's positioning is "the only job
//   board where every job is truly location-independent" - verified live
//   across multiple sampled listings: each one's applicantLocationRequirements
//   lists ~184 countries including Nigeria by name. So every listing on the
//   site is already worldwide-eligible; no per-card filtering is needed
//   before it's worth putting in front of an admin.
//
// INCREMENTAL SCAN:
//   ~15 listings per page, site depth verified live at ~20-24 pages (page 25
//   already 404s) - small enough that a full walk is cheap, but this still
//   scans oldest-page-first and stops once caught up to already-known leads,
//   the same convention every other incremental fetcher in this codebase
//   uses, so a future site-depth increase doesn't require a code change.
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const cheerio = require('cheerio');
const supabase = require('../../config/db');
const { filterOutExistingJobs } = require('../shared/existingJobsFilter');

const BASE_URL  = 'https://www.realworkfromanywhere.com';
const TIMEOUT   = 20000;
const HARD_MAX_PAGES  = 60;   // safety ceiling - real depth verified live at ~20-24 pages
const CAUGHT_UP_RATIO = 0.8;  // stop once ≥80% of a page's jobs are already-known leads
const DELAY_MS  = 400;        // politeness delay between requests

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  'Accept':     'text/html',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

const listingUrl = (page) => (page <= 1 ? `${BASE_URL}/` : `${BASE_URL}/page/${page}`);

// Every apply_link already stored as a lead from this publisher - used
// purely to detect "have we already scanned this far" so a run can stop
// early instead of re-walking the whole site.
const loadKnownUrls = async () => {
  const { data, error } = await supabase.from('job_leads').select('apply_link').eq('publisher', 'RealWorkFromAnywhere');
  if (error) { console.error('  [RWFA] ⚠️  Could not load known leads, scanning from scratch:', error.message); return new Set(); }
  return new Set((data || []).map(l => l.apply_link));
};

// ── STEP 1: scan listing pages, pulling title/company straight off each card ─
// Verified live: the page repeats some cards outside the main list (e.g. a
// "similar jobs" rail), so the same href can appear more than once per page
// - dedupe by URL both within a page and across the whole run, otherwise the
// same apply_link could appear twice in one upsert batch (Postgres rejects a
// single INSERT that targets the same ON CONFLICT row more than once).
const scanListingPages = async (knownUrls) => {
  const seen = new Set();
  const cards = [];

  for (let page = 1; page <= HARD_MAX_PAGES; page++) {
    let html;
    try {
      const res = await axios.get(listingUrl(page), { timeout: TIMEOUT, headers: HEADERS, validateStatus: s => s === 200 || s === 404 });
      if (res.status === 404) { console.log(`  [RWFA] Listing page ${page}: 404 (end of site) - stopping`); break; }
      html = res.data;
    } catch (e) {
      console.error(`  [RWFA] ❌ Listing page ${page} fetch error:`, e.response?.status || e.message);
      break;
    }

    const $ = cheerio.load(html);
    const jobCardEls = $('a[href^="/jobs/"]').filter((i, el) => $(el).find('h3').first().text().trim().length > 0);
    if (jobCardEls.length === 0) { console.log(`  [RWFA] Listing page ${page}: no jobs, stopping`); break; }

    const pageUrls = new Set();
    let pageKnownCount = 0;
    jobCardEls.each((i, el) => {
      const $el  = $(el);
      const href = $el.attr('href');
      const url  = `${BASE_URL}${href}`;
      pageUrls.add(url);
      if (knownUrls.has(url)) { pageKnownCount++; return; }
      if (seen.has(url)) return; // duplicate card on this page (e.g. "similar jobs" rail)
      seen.add(url);
      cards.push({
        url,
        title:   $el.find('h3').first().text().trim(),
        company: $el.find('p').first().text().trim(),
        logo:    $el.find('img').first().attr('src') || null,
      });
    });

    console.log(`  [RWFA] Listing page ${page}: ${pageUrls.size} unique job(s), ${pageKnownCount} already known`);

    if (pageUrls.size < 10) break; // fewer than a full page - this was the last one
    if (pageKnownCount / pageUrls.size >= CAUGHT_UP_RATIO) {
      console.log(`  [RWFA] Caught up to already-known leads at page ${page} - stopping (everything beyond is older)`);
      break;
    }
    await sleep(DELAY_MS);
  }

  return cards;
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
// Always returns [] to the main pipeline (never inserts into jobs directly) -
// everything found goes into job_leads for manual admin review.
const fetchRealWorkFromAnywhere = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 REALWORKFROMANYWHERE.COM LEADS (worldwide-only board → admin review queue)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const knownUrls = await loadKnownUrls();
  console.log(`  [RWFA] ${knownUrls.size} lead(s) already stored from this source - scanning until caught up`);

  const newCards = await scanListingPages(knownUrls);
  if (newCards.length === 0) {
    console.log('  [RWFA] ⚠️  No new leads found this run');
    return [];
  }

  const leadRows = newCards.map(c => ({
    title:          c.title.substring(0, 300),
    company:        (c.company || 'Unknown').substring(0, 300),
    apply_link:     c.url,
    publisher:      'RealWorkFromAnywhere',
    search_query:   'Anywhere in the World',
    search_country: null,
    posted_at:      null,
  }));

  // Never surface a lead for a job that's already live on VipRemota, no
  // matter how it got there - see shared/existingJobsFilter.js.
  const dedupedRows = await filterOutExistingJobs(leadRows);
  if (dedupedRows.length === 0) return [];

  const { error, count } = await supabase
    .from('job_leads')
    .upsert(dedupedRows, { onConflict: 'apply_link', ignoreDuplicates: true, count: 'exact' });

  if (error) console.error('  [RWFA] ❌ Error saving leads:', error.message);
  else console.log(`  [RWFA] ✅ ${count ?? dedupedRows.length} lead(s) added to the admin review queue`);

  return []; // never feeds the normal jobs pipeline
};

// ── EMPLOYMENT TYPE MAPPING (schema.org enum → VipRemota's plain strings) ────
const EMPLOYMENT_TYPE_MAP = {
  FULL_TIME:  'Full-time',
  PART_TIME:  'Part-time',
  CONTRACTOR: 'Contract',
  TEMPORARY:  'Contract',
  INTERN:     'Full-time',
};

// Re-fetches a realworkfromanywhere.com job page and extracts its schema.org
// JobPosting data - used by the "Publish Lead" admin action
// (routes/adminRoutes.js) to auto-fill title/description/salary/category
// once an admin has personally confirmed where the real apply link goes (see
// file header - that part can never be automated for this source).
const extractJobPosting = async (url) => {
  const res = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
  const $ = cheerio.load(res.data);

  let json = null;
  $('script[type="application/ld+json"]').each((i, el) => {
    if (json) return;
    try { const j = JSON.parse($(el).html()); if (j['@type'] === 'JobPosting') json = j; } catch { /* not this block */ }
  });
  if (!json) throw new Error('No structured job data found on that page - it may have been removed or the page format changed');

  const salary = json.baseSalary?.value || {};
  return {
    title:           json.title || '',
    company:         json.hiringOrganization?.name || '',
    description:     json.description || '',
    employment_type: EMPLOYMENT_TYPE_MAP[json.employmentType] || 'Full-time',
    salary_min:      salary.minValue || 0,
    salary_max:      salary.maxValue || 0,
    salary_currency: json.baseSalary?.currency || 'USD',
    posted_date:     json.datePosted || new Date().toISOString(),
    logo:            json.hiringOrganization?.logo || null,
  };
};

module.exports = { fetchRealWorkFromAnywhere, extractJobPosting };
