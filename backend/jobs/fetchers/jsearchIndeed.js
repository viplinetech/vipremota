'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — International Remote Job LEADS Fetcher (via JSearch)
//
// Source:  https://jsearch.p.rapidapi.com (RapidAPI, paid per request)
// Type:    Lead generation only - NOT a normal job-import fetcher.
//
// HOW THIS ONE IS DIFFERENT FROM EVERY OTHER FETCHER:
//   Every other fetcher in this pipeline (Greenhouse, Ashby boards, Working
//   Nomads) inserts directly into the `jobs` table for a member to see and
//   apply to. This one deliberately does NOT - by design (admin request),
//   it only extracts candidate links + minimal identifying info into a
//   separate `job_leads` table for an admin to manually review: click the
//   link, verify the company/role is real, then use the existing screenshot
//   batch importer (backend/routes/batchImportRoute.js) to actually publish
//   it. This function always returns [] to the main fetch pipeline (in
//   jobs/index.js) - it never contributes to insertJobs()/the jobs table
//   directly, and is intentionally NOT gated by source_policies (that gate
//   only applies to what actually reaches job seekers; a private admin
//   review queue isn't job-seeker-facing).
//
// WHY JSEARCH INSTEAD OF SCRAPING LINKEDIN/INDEED/GLASSDOOR DIRECTLY:
//   None of those platforms offer a free public job-search API, and
//   scraping any of them directly violates their Terms of Service - a real
//   legal/compliance risk for VipRemota. JSearch is Google for Jobs' own
//   aggregator - it legally surfaces public listings from all of these
//   platforms without scraping any of them.
//
// FILTERING OUT GATED APPLY LINKS (any publisher):
//   Verified live against real JSearch responses: the job_apply_is_direct
//   flag is unreliable (false even for a link that's plainly a company's
//   own ATS form). What actually holds up: when the publisher is Indeed or
//   LinkedIn, job_apply_link stays on their own domain (their account-gated
//   "Easy Apply" flow) - every other publisher's apply_link points to THAT
//   platform's own domain instead. So leads with an Indeed/LinkedIn-hosted
//   apply link are filtered out before ever reaching the queue - there's no
//   point handing an admin a link that just leads back into a gated flow.
//
// TARGETING "GENUINELY WORLDWIDE-OPEN" ROLES, NOT JUST "REMOTE":
//   The search queries explicitly use "work from anywhere / global remote /
//   worldwide" phrasing (the same list geoEngine uses in shared/
//   normalizer.js GEO_POSITIVE) rather than a generic "remote" query, which
//   usually just means remote-within-one-country.
//
// COST CONTROL:
//   JSearch bills per request. This fetcher runs a small fixed rotation of
//   queries per run (see QUERIES/COUNTRIES below), 1 request per query -
//   tune the counts once you know your RapidAPI plan's quota.
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const supabase = require('../../config/db');
const { filterOutExistingJobs } = require('../shared/existingJobsFilter');

const API_URL = 'https://jsearch.p.rapidapi.com/search';
const TIMEOUT  = 20000;

// Query text mirrors the exact "genuinely worldwide" phrasing this was
// asked for - Google for Jobs (which JSearch indexes) matches this against
// the real posting text, so these phrases surface roles that actually say
// this, not just anything tagged "remote".
const QUERIES = [
  'remote work from anywhere',
  'global remote jobs',
  'remote anywhere in the world',
  'worldwide remote jobs',
];

// JSearch's `country` param biases WHICH Google-for-Jobs regional index is
// searched (where the search itself originates from) - "mostly US" per this
// request, with UK included for breadth.
const COUNTRIES = ['us', 'gb'];

const NUM_PAGES_PER_QUERY = 1; // 1 request per (query, country) pair - keep low, this is a paid API

const getRapidApiCreds = async () => {
  const { data } = await supabase
    .from('site_settings')
    .select('key, value')
    .in('key', ['rapidapi_key', 'rapidapi_host']);
  const s = Object.fromEntries((data || []).map(r => [r.key, r.value]));
  return {
    key:  s.rapidapi_key  || process.env.RAPIDAPI_KEY || process.env.JSEARCH_API_KEY,
    host: s.rapidapi_host || 'jsearch.p.rapidapi.com',
  };
};

// ── GATED-APPLY DETECTION ─────────────────────────────────────────────────────
// ycombinator.com verified live this session: every job's real apply link is
// account.ycombinator.com/authenticate?... - a hard platform requirement to
// create/log into a YC account, not per-employer variance like remote.com.
// Same category as Indeed/LinkedIn Easy Apply.
const GATED_DOMAINS = ['indeed.com', 'linkedin.com', 'ycombinator.com'];

// Publishers excluded by admin request, regardless of where job_apply_link
// actually points - ZipRecruiter and Jooble are themselves aggregators (like
// Indeed/LinkedIn), so their apply_link is checked by name here rather than
// by domain the way BLOCKED_DOMAINS works below, since a single publisher
// can surface listings whose apply_link redirects through many different
// employer domains.
const BLOCKED_PUBLISHERS = ['ziprecruiter', 'jooble'];
const isBlockedPublisher = (publisher) => BLOCKED_PUBLISHERS.includes((publisher || '').trim().toLowerCase());

// Domains excluded by admin request/testing - either unreliable to click
// through (e.g. Monster's WAF returning 403/"waf blocked" to ordinary
// requests, verified live) or otherwise not worth surfacing as leads.
const BLOCKED_DOMAINS = [
  'rippling.com',
  'bebee.com',
  'weworkremotely.com',
  'stripe.com',
  'talents.studysmarter.co.uk',
  'toptal.com',
  // Was 'uk.talent.com' only - broadened to the base domain per admin
  // request so it also catches talent.com itself and every other regional
  // subdomain (fr.talent.com, us.talent.com, etc.), not just the UK one.
  'talent.com',
  'dailyremote.com',
  'monster.com',
  'remoterocketship.com',
  // Freelance bidding marketplaces, not real "apply and get hired" postings -
  // these need a proposal/connects/bid, a fundamentally different flow than
  // every other lead source here.
  'upwork.com',
  'fiverr.com',
  'freelancer.com',
  'talents.vaia.com',
  'unlimitedjourneystravel.com',
  'flexjobs.com',
  'builtinlondon.uk',
  'icims.com',
  // Generic - covers every company's own subdomain (gsk.wd5..., nextgen.wd5...,
  // automationanywhere.wd5..., etc.), not just the one seen so far.
  'myworkdayjobs.com',
  'jobgether.com',
  // Generic Railway.app-hosted scraper sites - remotezest, hirerivet, and
  // vacancyglobalpro all surfaced as leads from *.up.railway.app subdomains,
  // same throwaway-hosting pattern each time, not a real company career site.
  'up.railway.app',
  'up2staff.com',
  'jobshives.com',
  'theladders.com',
  'theelitejob.com',
  'adp.com',
  'dcg.co',
  'applyall.com',
  'kula.ai',
  // Blocked per admin request
  'himalayas.app',
  'remotive.com',
  'careerbuilder.com',
  'tealhq.com',
];

const matchesDomain = (applyLink, domainList) => {
  try {
    const host = new URL(applyLink).hostname.replace(/^www\./, '').toLowerCase();
    return domainList.some(d => host === d || host.endsWith(`.${d}`));
  } catch {
    return true; // unparsable URL - not worth putting in the queue
  }
};

const isGatedApplyLink = (applyLink) => matchesDomain(applyLink, GATED_DOMAINS);
const isBlockedDomain  = (applyLink) => matchesDomain(applyLink, BLOCKED_DOMAINS);

// ── PRE-FILTER: skip gated apply links, non-remote, and missing basics ───────
// Async because of the dismissed-lead domain check (leadDomainBlocklist.js) -
// an admin dismissing any lead from a domain, on ANY leads source, blocks
// that domain here too starting from the very next run.
const { isDomainBlocked } = require('../shared/leadDomainBlocklist');
const preFilter = async (raw) => {
  if (!raw.job_title || !raw.employer_name) return { pass: false, reason: 'MISSING_TITLE_OR_COMPANY' };
  if (!raw.job_apply_link) return { pass: false, reason: 'NO_APPLY_LINK' };
  if (isBlockedPublisher(raw.job_publisher)) return { pass: false, reason: 'BLOCKED_PUBLISHER' };
  if (isGatedApplyLink(raw.job_apply_link)) return { pass: false, reason: 'GATED_APPLY_DOMAIN' };
  if (isBlockedDomain(raw.job_apply_link)) return { pass: false, reason: 'BLOCKED_DOMAIN' };
  if (await isDomainBlocked(raw.job_apply_link)) return { pass: false, reason: 'ADMIN_DISMISSED_DOMAIN' };
  if (!raw.job_is_remote) return { pass: false, reason: 'NOT_REMOTE' };
  return { pass: true };
};

// ── FETCH ─────────────────────────────────────────────────────────────────────
const fetchAllJobs = async () => {
  const { key, host } = await getRapidApiCreds();
  if (!key) {
    console.log('  [JS] ⚠️  No RapidAPI key configured (site_settings.rapidapi_key) - skipping this run');
    return [];
  }

  const allJobs = [];
  const seenIds = new Set(); // same job can surface under more than one query

  for (const country of COUNTRIES) {
    for (const query of QUERIES) {
      try {
        const res = await axios.get(API_URL, {
          params: { query, country, page: '1', num_pages: String(NUM_PAGES_PER_QUERY), remote_jobs_only: 'true' },
          headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': host },
          timeout: TIMEOUT,
        });
        const pageJobs = res.data?.data || [];
        let added = 0;
        for (const job of pageJobs) {
          if (job.job_id && seenIds.has(job.job_id)) continue;
          if (job.job_id) seenIds.add(job.job_id);
          allJobs.push({ ...job, _query: query, _country: country });
          added++;
        }
        console.log(`  [JS] "${query}" (${country}): ${pageJobs.length} raw, ${added} new`);
      } catch (e) {
        console.error(`  [JS] ❌ Fetch error for "${query}" (${country}):`, e.response?.data?.message || e.message);
      }
    }
  }
  return allJobs;
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
// Always returns [] to the main pipeline - see the file header. Everything
// that passes the pre-filter is upserted into job_leads (deduped by
// apply_link's unique constraint) for manual admin review.
const fetchJSearchIndeed = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 INTERNATIONAL REMOTE LEADS (JSearch → admin review queue)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const rawJobs = await fetchAllJobs();
  if (rawJobs.length === 0) {
    console.log('  [JS] ⚠️  No leads fetched this run');
    return [];
  }

  console.log(`\n  [JS] Pre-filtering ${rawJobs.length} leads (no Indeed/LinkedIn gated apply, no ZipRecruiter/Jooble, remote only)...`);
  const passed = [];
  const failReasons = {};
  for (const raw of rawJobs) {
    // eslint-disable-next-line no-await-in-loop
    const check = await preFilter(raw);
    if (check.pass) passed.push(raw);
    else failReasons[check.reason] = (failReasons[check.reason] || 0) + 1;
  }
  console.log(`  [JS] Pre-filter: ✅ ${passed.length} passed | ❌ ${rawJobs.length - passed.length} rejected`);
  if (Object.keys(failReasons).length) {
    console.log(`  [JS] Rejection reasons: ${Object.entries(failReasons).map(([r, n]) => `${r}=${n}`).join(', ')}`);
  }

  if (passed.length === 0) return [];

  let leadRows = passed.map(raw => ({
    title:          (raw.job_title || '').substring(0, 300),
    company:        (raw.employer_name || '').substring(0, 300),
    apply_link:     raw.job_apply_link,
    publisher:      raw.job_publisher || null,
    search_query:   raw._query,
    search_country: raw._country,
    posted_at:      raw.job_posted_at_datetime_utc || null,
  }));

  // Never surface a lead for a job that's already live on VipRemota, no
  // matter how it got there - see shared/existingJobsFilter.js.
  leadRows = await filterOutExistingJobs(leadRows);
  if (leadRows.length === 0) return [];

  const { error, count } = await supabase
    .from('job_leads')
    .upsert(leadRows, { onConflict: 'apply_link', ignoreDuplicates: true, count: 'exact' });

  if (error) {
    console.error('  [JS] ❌ Error saving leads:', error.message);
  } else {
    console.log(`  [JS] ✅ ${count ?? leadRows.length} lead(s) added to the admin review queue`);
  }

  return []; // never feeds the normal jobs pipeline
};

module.exports = { fetchJSearchIndeed };
