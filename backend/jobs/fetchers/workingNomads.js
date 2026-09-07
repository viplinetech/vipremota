'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Working Nomads Fetcher
// Source:  https://www.workingnomads.com
// Type:    Tier 3 Aggregator
//
// IMPORTANT: this fetcher deliberately uses Working Nomads' internal
// Elasticsearch search endpoint (https://www.workingnomads.com/jobsapi/_search),
// NOT their documented public feed (https://www.workingnomads.com/api/exposed_jobs/).
// The public feed only exposes a free-text `location` string with no reliable
// way to isolate jobs genuinely open to "Anywhere", which is a hard
// requirement for this fetcher. The Elasticsearch endpoint is what their own
// website's location filter calls directly from client-side JavaScript, so it
// is reachable with no authentication, but it is NOT a documented, contracted
// public API. It could change shape, get rate-limited, or be restricted at
// any time without notice, unlike the exposed_jobs feed. If this fetcher
// starts failing, check whether this endpoint or its query shape has changed
// before assuming a code bug.
//
// ENDPOINT CHARACTERISTICS (verified from live data):
//   - POST body: { query: { bool: { filter: [{ terms: { locations: ["Anywhere"] } }] } }, size, from }
//   - `locations` is a real structured array field on each job document, not
//     the free-text `location` field the public feed exposes. A job tagged
//     exactly "Anywhere" there is genuinely open to candidates anywhere.
//   - Each hit also carries a real `expired` boolean maintained by Working
//     Nomads itself, more reliable than inferring expiry from age alone.
//   - Job page URL pattern: https://www.workingnomads.com/jobs/{slug}
//
// PIPELINE:
//   1. POST search for jobs tagged locations:["Anywhere"], excluding expired
//   2. Archive any of our stored jobs missing from the current result set
//   3. Normalize to standard VipRemota job shape
//   4. Run full 7-engine validation pipeline
//   5. Return clean array for dedup + insert in index.js
//
// ATTRIBUTION:
//   source_url  = direct workingnomads.com link to job
//   source_name = 'Working Nomads'
//   attribution = 'Originally posted on Working Nomads'
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const supabase = require('../../config/db');
const { norm }                = require('../shared/normalizer');
const { runDecisionPipeline } = require('../shared/validators');

// ── SOURCE IDENTITY ───────────────────────────────────────────────────────────
const SOURCE_KEY  = 'workingnomads';
const SOURCE_NAME = 'Working Nomads';
const SOURCE_URL  = 'https://www.workingnomads.com';
const SEARCH_URL  = 'https://www.workingnomads.com/jobsapi/_search';
const TIMEOUT     = 25000;

const HEADERS = {
  'User-Agent':   'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  'Content-Type': 'application/json',
  'Accept':       'application/json',
};

// ── SINGLE JOB NORMALIZER ─────────────────────────────────────────────────────
const normalizeJob = (raw) => {
  const tags = Array.isArray(raw.all_tags) && raw.all_tags.length
    ? raw.all_tags.slice(0, 10)
    : (Array.isArray(raw.tags) ? raw.tags.slice(0, 10) : []);

  const sourceUrl = raw.slug ? `${SOURCE_URL}/jobs/${raw.slug}` : '';

  return norm({
    title:       raw.title,
    company:     raw.company || 'Unknown',
    description: raw.description || '',
    apply_link:  raw.apply_url || sourceUrl,
    source_url:  sourceUrl,
    type:        raw.position_type || 'Full-time',
    category:    raw.category_name || '',
    tags,
    location:    'Anywhere',
    logo:        null,
    date:        raw.pub_date || new Date().toISOString(),
  }, SOURCE_KEY, SOURCE_NAME, false);
};

// ── PRE-FILTER ────────────────────────────────────────────────────────────────
const preFilter = (raw) => {
  if (!raw.title || raw.title.trim().length < 3) {
    return { pass: false, reason: 'NO_TITLE' };
  }
  if (!raw.slug) {
    return { pass: false, reason: 'NO_SLUG' };
  }
  if (raw.expired === true) {
    return { pass: false, reason: 'EXPIRED' };
  }
  // Defensive re-check even though the search query already filters on this,
  // in case Working Nomads ever changes what the query returns.
  if (!Array.isArray(raw.locations) || !raw.locations.includes('Anywhere')) {
    return { pass: false, reason: 'NOT_TAGGED_ANYWHERE' };
  }
  return { pass: true };
};

// ── FETCH ─────────────────────────────────────────────────────────────────────
const fetchAllJobs = async () => {
  console.log(`  [WN] Working Nomads — searching for jobs tagged "Anywhere"...`);

  try {
    const res = await axios.post(SEARCH_URL, {
      query: { bool: { filter: [{ terms: { locations: ['Anywhere'] } }] } },
      size: 500,
      from: 0,
    }, { timeout: TIMEOUT, headers: HEADERS });

    const hits = res.data?.hits?.hits || [];
    const jobs = hits.map(h => h._source).filter(Boolean);
    console.log(`  [WN] Fetched: ${jobs.length} jobs tagged "Anywhere"`);
    return jobs;

  } catch (e) {
    console.error(`  [WN] ❌ Fetch error:`, e.message);
    return [];
  }
};

// ── ARCHIVE JOBS NO LONGER LISTED ─────────────────────────────────────────────
// Working Nomads' search always returns its full current set of "Anywhere"
// jobs, so any job we previously stored whose source_url is missing from the
// latest fetch has genuinely closed or moved off "Anywhere" on their end.
const archiveGoneJobs = async (currentUrls) => {
  if (!currentUrls.length) return 0; // Guard: never mass-archive on an empty/failed fetch.

  const { data: existing, error } = await supabase
    .from('jobs')
    .select('id, source_url')
    .eq('source', SOURCE_KEY)
    .eq('status', 'active');

  if (error || !existing) {
    console.error('  [WN] ⚠️  Could not load existing jobs for archival check:', error?.message);
    return 0;
  }

  const currentSet = new Set(currentUrls);
  const goneIds = existing.filter(j => !currentSet.has(j.source_url)).map(j => j.id);
  if (!goneIds.length) return 0;

  const { error: updateErr } = await supabase.from('jobs').update({ status: 'expired' }).in('id', goneIds);
  if (updateErr) {
    console.error('  [WN] ⚠️  Archive update error:', updateErr.message);
    return 0;
  }

  console.log(`  [WN] 🗑️  Archived ${goneIds.length} job(s) no longer tagged "Anywhere" on Working Nomads`);
  return goneIds.length;
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
const fetchWorkingNomads = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 WORKING NOMADS FETCHER (Anywhere only)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    fetched:          0,
    preFilterPassed:  0,
    preFilterFailed:  0,
    validationPassed: 0,
    validationFailed: 0,
    needsReview:      0,
  };

  // Step 1 — Fetch all "Anywhere"-tagged jobs
  const rawJobs = await fetchAllJobs();
  stats.fetched = rawJobs.length;

  if (rawJobs.length === 0) {
    console.log('  [WN] ⚠️  No jobs fetched — check API connectivity or endpoint shape');
    return [];
  }

  // Step 1b — Archive any of our stored jobs no longer in the current result set
  const currentUrls = rawJobs.filter(j => j.slug).map(j => `${SOURCE_URL}/jobs/${j.slug}`);
  await archiveGoneJobs(currentUrls);

  // Step 2 — Pre-filter
  console.log(`\n  [WN] Pre-filtering ${rawJobs.length} jobs...`);
  const preFilterPassed = [];
  for (const raw of rawJobs) {
    const check = preFilter(raw);
    if (check.pass) preFilterPassed.push(raw);
    else stats.preFilterFailed++;
  }
  stats.preFilterPassed = preFilterPassed.length;
  console.log(`  [WN] Pre-filter: ✅ ${stats.preFilterPassed} passed | ❌ ${stats.preFilterFailed} rejected`);

  // Step 3 — Normalize
  console.log(`  [WN] Normalizing ${preFilterPassed.length} jobs...`);
  const normalized = preFilterPassed
    .map(normalizeJob)
    .filter(j => j.title && j.company && j.source_url);
  console.log(`  [WN] Normalized: ${normalized.length} valid jobs`);

  // Step 4 — Run 7-engine validation pipeline
  console.log(`  [WN] Running validation pipeline (7 rule engines)...`);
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
      // Geo eligibility is now confirmed directly from Working Nomads' own
      // "Anywhere" tag rather than inferred from free text, so a clean pass
      // here auto-publishes instead of sitting in the draft review queue,
      // matching how Greenhouse (Tier 1) is already handled.
      job.status = 'active';
      validated.push(job);
      stats.validationPassed++;
    }
  }

  const allPassed = [...validated, ...needsReview];

  console.log(`\n  [WN] ✅ WORKING NOMADS SUMMARY:`);
  console.log(`       Fetched:          ${stats.fetched}`);
  console.log(`       Pre-filter pass:  ${stats.preFilterPassed}`);
  console.log(`       Pre-filter fail:  ${stats.preFilterFailed}`);
  console.log(`       Normalized:       ${normalized.length}`);
  console.log(`       Validation pass:  ${stats.validationPassed} (→ draft)`);
  console.log(`       Needs review:     ${stats.needsReview} (→ needs_review)`);
  console.log(`       Validation fail:  ${stats.validationFailed} (→ discarded)`);
  console.log(`       Ready for dedup:  ${allPassed.length}`);

  return allPassed;
};

module.exports = { fetchWorkingNomads };
