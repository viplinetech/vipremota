'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Remote.com LEADS Fetcher (Anywhere only)
//
// Source:  https://remote.com/jobs (Remote Technology Inc.'s own job board)
// Type:    Lead generation only - NOT a normal job-import fetcher. Same
//          model as jobs/fetchers/jsearchIndeed.js: writes to job_leads for
//          manual admin review, never inserts into the jobs table.
//
// WHY THIS ISN'T A NORMAL AUTO-IMPORT FETCHER:
//   Every job's "Quick Apply" button destination is decided by client-side
//   JavaScript at click time (likely an internal API call checking whether
//   the employer uses remote.com's own hosted application form or hands off
//   to their real ATS, e.g. Lever) - verified live this session: the same
//   button, same markup, same schema.org directApply:false metadata appears
//   on EVERY job regardless of where it actually goes, and a plain HTTP
//   fetch never shows a server-side redirect (checked explicitly - none of
//   the sampled URLs redirect at the HTTP level). So there is no reliable
//   way to tell, from the page alone, whether a given listing will take a
//   candidate straight to the employer's real career page or trap them in
//   remote.com's own in-platform form. An admin clicking through personally
//   is the only reliable way to know - hence leads, not auto-import.
//
// WHY HTML PARSING (there's no public API - see prior research, unchanged):
//   remote.com/jobs has no documented public API, but listing cards and
//   each job's schema.org JobPosting JSON-LD ARE server-rendered directly
//   into the HTML - legitimate parsing of a publicly served page, no login,
//   no paywall, no bot-block being evaded.
//
// THE "ANYWHERE" + NIGERIA-ELIGIBILITY FILTER (unchanged, still valuable):
//   Only listing cards tagged exactly "Anywhere" (the country/timezone
//   badge) are kept, then each candidate's detail-page JSON-LD is checked
//   for applicantLocationRequirements - an explicit country list. Verified
//   live: an "Anywhere"-tagged role lists ~195 countries there, including
//   Nigeria by name - a structural confirmation, not just trusting the UI
//   label, before a link is even worth putting in front of an admin.
//
// INCREMENTAL SCAN (unchanged - still the right call for a leads queue too):
//   ~285 pages / ~5,700 total listings, sorted strictly newest-first
//   (verified live). Each run walks pages from 1 upward and stops once
//   caught up to already-known leads, instead of re-scanning the whole site
//   every time.
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const cheerio = require('cheerio');
const supabase = require('../../config/db');
const { filterOutExistingJobs } = require('../shared/existingJobsFilter');

const BASE_URL   = 'https://remote.com';
const LIST_URL   = `${BASE_URL}/jobs/all`;
const TIMEOUT    = 20000;
const HARD_MAX_PAGES  = 300;  // safety ceiling - matches the site's actual real depth (~285 pages), verified live
const CAUGHT_UP_RATIO = 0.8;  // stop once ≥80% of a page's jobs are already-known leads
const DELAY_MS   = 400;       // politeness delay between requests

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  'Accept':     'text/html',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Every apply_link already stored as a lead from this publisher - used
// purely to detect "have we already scanned this far" so a run can stop
// early instead of re-walking the whole site.
const loadKnownUrls = async () => {
  const { data, error } = await supabase.from('job_leads').select('apply_link').eq('publisher', 'Remote.com');
  if (error) { console.error('  [RC] ⚠️  Could not load known leads, scanning from scratch:', error.message); return new Set(); }
  return new Set((data || []).map(l => l.apply_link));
};

// ── STEP 1: scan listing pages, keep only "Anywhere"-tagged cards ────────────
const scanListingPages = async (knownUrls) => {
  const anywhereCards = [];

  for (let page = 1; page <= HARD_MAX_PAGES; page++) {
    let html;
    try {
      const res = await axios.get(LIST_URL, { params: { page }, timeout: TIMEOUT, headers: HEADERS });
      html = res.data;
    } catch (e) {
      console.error(`  [RC] ❌ Listing page ${page} fetch error:`, e.response?.status || e.message);
      break;
    }

    const $ = cheerio.load(html);
    const jobLinks = $('a[href*="/jobs/"]').filter((i, el) => {
      const href = $(el).attr('href');
      return href && href.split('/').length >= 4 && !href.includes('sign-') && href !== '/jobs/all';
    });

    if (jobLinks.length === 0) { console.log(`  [RC] Listing page ${page}: no jobs, stopping`); break; }

    let pageAnywhereCount = 0;
    let pageKnownCount    = 0;
    jobLinks.each((i, el) => {
      const $el  = $(el);
      const href = $el.attr('href');
      const title = $el.text().trim();
      const card  = $el.parent().parent().parent().parent(); // verified card boundary
      const company = card.find('span.sc-3fbe8085-0.cFnzyU').first().text().trim()
                    || card.find('img[alt]').attr('alt') || 'Unknown';
      const badgeTexts = card.find('ul li span.sc-3fbe8085-0.ljRVrH').map((j, s) => $(s).text().replace(/\s+/g, ' ').trim()).get();

      if (knownUrls.has(`${BASE_URL}${href}`)) pageKnownCount++;
      if (badgeTexts.some(t => t.toLowerCase() === 'anywhere')) {
        anywhereCards.push({ href, title, company });
        pageAnywhereCount++;
      }
    });

    console.log(`  [RC] Listing page ${page}: ${jobLinks.length} jobs, ${pageAnywhereCount} tagged "Anywhere", ${pageKnownCount} already known`);

    if (jobLinks.length < 20) break; // fewer than a full page - this was the last one
    if (pageKnownCount / jobLinks.length >= CAUGHT_UP_RATIO) {
      console.log(`  [RC] Caught up to already-known leads at page ${page} - stopping (everything beyond is older)`);
      break;
    }
    await sleep(DELAY_MS);
  }

  return anywhereCards;
};

// ── STEP 2: fetch each Anywhere job's detail page, confirm Nigeria-eligible ──
const { isDomainBlocked } = require('../shared/leadDomainBlocklist');
const checkJobDetail = async (card) => {
  const url = `${BASE_URL}${card.href}`;
  // Dismissing any lead blocks its domain going forward (see
  // leadDomainBlocklist.js) - remote.com's own domain is exempt from this
  // (dismissing one bad remote.com lead shouldn't silently block every
  // future remote.com lead), but this still matters here in the rare case
  // a future version of this fetcher records a different confirmed domain.
  if (await isDomainBlocked(url)) return { pass: false, reason: 'ADMIN_DISMISSED_DOMAIN' };
  try {
    const res = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    const $ = cheerio.load(res.data);
    const ldJsonRaw = $('script[type="application/ld+json"]').first().html();
    if (!ldJsonRaw) return { pass: false, reason: 'NO_JSONLD' };

    let json;
    try { json = JSON.parse(ldJsonRaw); } catch { return { pass: false, reason: 'BAD_JSONLD' }; }

    const countries = Array.isArray(json.applicantLocationRequirements)
      ? json.applicantLocationRequirements.map(c => (c.name || '').toLowerCase())
      : null;
    const nigeriaEligible = !countries || countries.includes('nigeria');
    if (!nigeriaEligible) return { pass: false, reason: 'NIGERIA_NOT_IN_LOCATION_LIST' };

    return { pass: true, json, url };
  } catch (e) {
    return { pass: false, reason: `FETCH_ERROR:${e.response?.status || e.message}` };
  }
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
// Always returns [] to the main pipeline (never inserts into jobs directly)
// - everything that passes goes into job_leads for manual admin review.
const fetchRemoteCom = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 REMOTE.COM LEADS (Anywhere only → admin review queue)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const knownUrls = await loadKnownUrls();
  console.log(`  [RC] ${knownUrls.size} lead(s) already stored from this source - scanning until caught up`);

  const anywhereCards = await scanListingPages(knownUrls);
  const newCards = anywhereCards.filter(c => !knownUrls.has(`${BASE_URL}${c.href}`));
  if (newCards.length === 0) {
    console.log('  [RC] ⚠️  No new "Anywhere" leads found this run');
    return [];
  }

  console.log(`\n  [RC] Checking Nigeria-eligibility for ${newCards.length} new "Anywhere" leads...`);
  const leadRows = [];
  let detailFailed = 0, notNigeriaEligible = 0;
  for (const card of newCards) {
    const detail = await checkJobDetail(card);
    if (!detail.pass) {
      if (detail.reason === 'NIGERIA_NOT_IN_LOCATION_LIST') notNigeriaEligible++;
      else detailFailed++;
      await sleep(DELAY_MS);
      continue;
    }
    leadRows.push({
      title:          (detail.json.title || card.title || '').substring(0, 300),
      company:        (detail.json.hiringOrganization?.name || card.company || '').substring(0, 300),
      apply_link:     detail.url,
      publisher:      'Remote.com',
      search_query:   'Anywhere',
      search_country: null,
      posted_at:      detail.json.datePosted || null,
    });
    await sleep(DELAY_MS);
  }

  console.log(`  [RC] Eligibility check: ✅ ${leadRows.length} usable | ❌ ${detailFailed} failed | 🚫 ${notNigeriaEligible} not Nigeria-eligible despite "Anywhere" tag`);

  if (leadRows.length === 0) return [];

  // Never surface a lead for a job that's already live on VipRemota, no
  // matter how it got there - see shared/existingJobsFilter.js.
  const dedupedRows = await filterOutExistingJobs(leadRows);
  if (dedupedRows.length === 0) return [];

  const { error, count } = await supabase
    .from('job_leads')
    .upsert(dedupedRows, { onConflict: 'apply_link', ignoreDuplicates: true, count: 'exact' });

  if (error) console.error('  [RC] ❌ Error saving leads:', error.message);
  else console.log(`  [RC] ✅ ${count ?? dedupedRows.length} lead(s) added to the admin review queue`);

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

// Re-fetches a remote.com job page and extracts its schema.org JobPosting
// data - used by the "Publish Lead" admin action (routes/adminRoutes.js) to
// auto-fill title/description/salary/category once an admin has personally
// confirmed where the real apply link goes (see file header - that part can
// never be automated). Separate from checkJobDetail() above since this one
// doesn't need the Nigeria-eligibility re-check - an admin publishing a lead
// has already looked at the actual job.
const extractJobPosting = async (url) => {
  const res = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
  const $ = cheerio.load(res.data);
  const ldJsonRaw = $('script[type="application/ld+json"]').first().html();
  if (!ldJsonRaw) throw new Error('No structured job data found on that page');
  const json = JSON.parse(ldJsonRaw);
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

module.exports = { fetchRemoteCom, extractJobPosting };
