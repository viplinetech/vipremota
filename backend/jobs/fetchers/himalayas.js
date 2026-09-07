'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Himalayas Fetcher
// Source:  https://himalayas.app
// Type:    Tier 3 Aggregator (free public JSON API — no auth required)
// Docs:    https://himalayas.app/docs/remote-jobs-api
//
// PAGINATION STRATEGY:
//   Uses the BROWSE endpoint (/jobs/api) with offset pagination.
//   The SEARCH endpoint (/jobs/api/search?worldwide=true) only returns
//   ~52 jobs via page-based pagination despite reporting 1,412 total.
//   The browse endpoint returns ALL 106k jobs — we filter worldwide
//   ourselves using locationRestrictions: [] (empty = worldwide).
//
// WORLDWIDE FILTER (client-side):
//   locationRestrictions: []     → WORLDWIDE — accept
//   locationRestrictions: ['DE'] → restricted — reject in preFilter
//
// ATTRIBUTION:
//   source_url  = direct himalayas.app link to job (applicationLink field)
//   source_name = 'Himalayas'
//   attribution = 'Originally posted on Himalayas'
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const { norm }                = require('../shared/normalizer');
const { runDecisionPipeline } = require('../shared/validators');

// ── SOURCE IDENTITY ───────────────────────────────────────────────────────────
const SOURCE_KEY  = 'himalayas';
const SOURCE_NAME = 'Himalayas';
const SOURCE_BASE = 'https://himalayas.app';

// ── API CONFIG ────────────────────────────────────────────────────────────────
// Browse endpoint — returns all jobs, paginated by offset
// We filter worldwide ourselves via locationRestrictions in preFilter
const API_BASE   = 'https://himalayas.app/jobs/api/search?worldwide=true';
const PAGE_LIMIT = 20;     // Himalayas hard max per request
const PAGE_DELAY = 300;    // ms between pages — be polite
const MAX_PAGES  = 150;    // Safety cap: 150 × 20 = 3,000 jobs max
const TIMEOUT    = 20000;  // 20s per request

const sleep = ms => new Promise(r => setTimeout(r, ms));

const HEADERS = {
  'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)',
  'Accept':     'application/json',
};

// ── GEO TITLE FILTER ─────────────────────────────────────────────────────────
// Himalayas' locationRestrictions field sometimes misses title-level restrictions
// e.g. "Expert Test Analyst - remote from EU" had empty locationRestrictions
// So we also check the title for geo keywords
const TITLE_GEO_REJECT = [
  'ukraine','poland','france','germany','japan','india','brazil','mexico',
  'spain','italy','netherlands','sweden','norway','denmark','finland',
  'israel','singapore','australia','canada','egypt','south africa',
  'kenya','ghana','turkey','russia','china','korea','taiwan','hong kong',
  'new zealand','united states','united kingdom','great britain',
  'new york','los angeles','san francisco','chicago','seattle','boston',
  'dallas','houston','atlanta','miami','denver','austin','phoenix',
  'nashville','bay area','silicon valley','washington dc',
  'london','berlin','paris','amsterdam','toronto','sydney','dubai','tokyo',
  'emea','latam','apac','dach','nordics','benelux','mena',
  'north america','latin america','middle east','northern europe',
  'southern europe','western europe','eastern europe','southeast asia',
];

const TERRITORY_PATTERNS = [
  /territory\s+account/i,
  /named\s+account\s+executive/i,
  /majors\s+account/i,
  /regional\s+(sales|manager|director|vp)/i,
  /country\s+manager/i,
  /area\s+manager/i,
  /district\s+manager/i,
  /field\s+(sales|rep|engineer)/i,
  /remote\s+(from|in|within)\s+(eu|europe|uk|us|usa|canada|australia)/i,
  /\b(eu|europe|uk|us)\s+only\b/i,
  /\b(dach|emea|latam|apac)\b/i,
];

const titlePassesGeoFilter = (title = '') => {
  const ttl = title.toLowerCase();
  for (const geo of TITLE_GEO_REJECT) {
    if (ttl.includes(geo)) return false;
  }
  for (const pattern of TERRITORY_PATTERNS) {
    if (pattern.test(title)) return false;
  }
  return true;
};

// ── LOCATION RESOLVER ─────────────────────────────────────────────────────────
const resolveLocation = (job) => {
  const restrictions = job.locationRestrictions || [];
  if (!Array.isArray(restrictions) || restrictions.length === 0) return 'Worldwide';
  return restrictions.join(', ');
};

// ── SALARY RESOLVER ───────────────────────────────────────────────────────────
const resolveSalary = (job) => {
  const min      = Number(job.minSalary || job.salaryMin || 0);
  const max      = Number(job.maxSalary || job.salaryMax || 0);
  const currency = job.currency || 'USD';
  let display    = '';
  if (min > 0 && max > 0) display = `${currency} ${min.toLocaleString()}–${max.toLocaleString()}/yr`;
  else if (min > 0)        display = `${currency} ${min.toLocaleString()}+/yr`;
  const toMonthly = n => n > 0 ? Math.round(n / 12) : 0;
  return {
    salary_display:  display,
    salary_min:      toMonthly(min),
    salary_max:      toMonthly(max),
    salary_currency: currency,
  };
};

// ── SINGLE JOB NORMALIZER ─────────────────────────────────────────────────────
const normalizeJob = (raw) => {
  const salary   = resolveSalary(raw);
  const location = resolveLocation(raw);

  // source_url = direct link to this specific job on Himalayas
  // applicationLink is the correct field (verified from live API)
  const sourceUrl = raw.applicationLink || '';

  return norm({
    title:          raw.title,
    company:        raw.company?.name || raw.companyName || 'Unknown',
    description:    raw.description   || '',
    apply_link:     raw.applicationLink || '',
    source_url:     sourceUrl,
    type:           raw.jobType  || raw.employmentType || 'Full-time',
    salary_display: salary.salary_display,
    salary_min:     salary.salary_min,
    salary_max:     salary.salary_max,
    currency:       salary.salary_currency,
    category:       raw.categories?.[0] || raw.category || '',
    tags:           raw.skills   || raw.tags || [],
    location,
    logo:           raw.company?.logo || raw.companyLogo || null,
    date:           raw.createdAt || raw.publishedAt || new Date().toISOString(),
  }, SOURCE_KEY, SOURCE_NAME, false);
};

// ── PRE-FILTER ────────────────────────────────────────────────────────────────
// Runs BEFORE validation pipeline — uses Himalayas' structured fields
// This is our worldwide filter since we use the browse (unfiltered) endpoint
const preFilter = (raw) => {
  // Must have a title
  if (!raw.title || raw.title.trim().length < 3) {
    return { pass: false, reason: 'NO_TITLE' };
  }

  // Must have applicationLink (our source_url / dedup key)
  if (!raw.applicationLink) {
    return { pass: false, reason: 'NO_APPLICATION_LINK' };
  }

  // ── WORLDWIDE FILTER ───────────────────────────────────────────────────────
  // locationRestrictions: [] = worldwide (accept)
  // locationRestrictions: ['US','UK'] = restricted (reject)
  const restrictions = raw.locationRestrictions || [];
  if (Array.isArray(restrictions) && restrictions.length > 0) {
    return { pass: false, reason: `LOCATION_RESTRICTED: [${restrictions.join(', ')}]` };
  }

  // Title must not contain geo keywords
  if (!titlePassesGeoFilter(raw.title)) {
    return { pass: false, reason: `GEO_TITLE: "${raw.title}"` };
  }

  return { pass: true };
};

// ── FETCH ALL PAGES ───────────────────────────────────────────────────────────
// Uses browse endpoint with OFFSET pagination — fetches all 106k jobs
// and filters worldwide via preFilter (locationRestrictions check).
// The search endpoint page-based pagination only serves ~52 jobs total.
const fetchAllPages = async () => {
  const allRaw = [];
  let page     = 1;
  let total    = null;

  console.log(`  [HM] Himalayas — fetching worldwide jobs...`);

  while (page <= MAX_PAGES) {
    try {
      const url = `${API_BASE}&limit=${PAGE_LIMIT}&page=${page}`;
      const res = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });

      const jobs     = res.data?.jobs || [];
      const returned = jobs.length;

      if (total === null) {
        total = res.data?.totalCount || 0;
        console.log(`  [HM] Total worldwide (API reports): ${total}`);
      }

      if (returned === 0) break;

      allRaw.push(...jobs);
      console.log(`  [HM] Page ${page}: ${returned} jobs (running: ${allRaw.length})`);

      if (allRaw.length >= total) break;

      page++;
      await sleep(PAGE_DELAY);

    } catch (e) {
      if (e.response?.status === 429) {
        console.log(`  [HM] Rate limited — waiting 60s...`);
        await sleep(60000);
        continue;
      }
      console.error(`  [HM] ❌ Error on page ${page}:`, e.message);
      break;
    }
  }

  console.log(`  [HM] Fetch complete: ${allRaw.length} jobs retrieved`);
  return allRaw;
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
const fetchHimalayas = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 HIMALAYAS FETCHER');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    fetched:          0,
    preFilterPassed:  0,
    preFilterFailed:  0,
    validationPassed: 0,
    validationFailed: 0,
    needsReview:      0,
  };

  // Step 1 — Fetch all pages (worldwide pre-filtered inline)
  const rawJobs = await fetchAllPages();
  stats.fetched = rawJobs.length;

  if (rawJobs.length === 0) {
    console.log('  [HM] ⚠️  No jobs fetched — check API connectivity');
    return [];
  }

  // Step 2 — Pre-filter (title geo check + applicationLink check)
  console.log(`\n  [HM] Pre-filtering ${rawJobs.length} worldwide jobs...`);
  const preFilterPassed = [];
  for (const raw of rawJobs) {
    const check = preFilter(raw);
    if (check.pass) preFilterPassed.push(raw);
    else stats.preFilterFailed++;
  }
  stats.preFilterPassed = preFilterPassed.length;
  console.log(`  [HM] Pre-filter: ✅ ${stats.preFilterPassed} passed | ❌ ${stats.preFilterFailed} rejected`);

  // Step 3 — Normalize
  console.log(`  [HM] Normalizing ${preFilterPassed.length} jobs...`);
  const normalized = preFilterPassed
    .map(normalizeJob)
    .filter(j => j.title && j.company && j.source_url);
  console.log(`  [HM] Normalized: ${normalized.length} valid jobs (with source_url)`);

  // Step 4 — Run 7-engine validation pipeline
  console.log(`  [HM] Running validation pipeline (7 rule engines)...`);
  const validated   = [];
  const needsReview = [];

  for (const job of normalized) {
    const decision = runDecisionPipeline(job, false);
    if (!decision.eligible) { stats.validationFailed++; continue; }
    if (decision.needsReview) {
      job.status = 'needs_review';
      needsReview.push(job);
      stats.needsReview++;
    } else {
      job.status = 'draft';
      validated.push(job);
      stats.validationPassed++;
    }
  }

  const allPassed = [...validated, ...needsReview];

  console.log(`\n  [HM] ✅ HIMALAYAS SUMMARY:`);
  console.log(`       Fetched (worldwide): ${stats.fetched}`);
  console.log(`       Pre-filter pass:     ${stats.preFilterPassed}`);
  console.log(`       Pre-filter fail:     ${stats.preFilterFailed}`);
  console.log(`       Normalized+valid:    ${normalized.length}`);
  console.log(`       Validation pass:     ${stats.validationPassed} (→ draft)`);
  console.log(`       Needs review:        ${stats.needsReview} (→ needs_review)`);
  console.log(`       Validation fail:     ${stats.validationFailed} (→ discarded)`);
  console.log(`       Ready for dedup:     ${allPassed.length}`);

  return allPassed;
};

module.exports = { fetchHimalayas };