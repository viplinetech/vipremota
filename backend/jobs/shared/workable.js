'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Shared Workable Fetch Helper
//
// Workable's public widget API (`?details=true`) returns full job data with
// no authentication required, identical shape across every company on the
// platform — mirrors shared/ashby.js for the Ashby-hosted sources.
//
// Endpoint: https://apply.workable.com/api/v1/widget/accounts/{account}?details=true
//
// STRICT REMOTE ONLY:
//   Workable's `telecommuting` boolean is the authoritative remote signal.
//   Only telecommuting === true passes — Hybrid/OnSite roles (common even on
//   otherwise-African-friendly boards, e.g. clinical/front-desk roles) are
//   hard-rejected here, same rule as the Ashby fetchers.
// ─────────────────────────────────────────────────────────────────────────────

const axios    = require('axios');
const { norm } = require('./normalizer');
const supabase = require('../../config/db');

const TIMEOUT = 15000;
const HEADERS = {
  'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)',
  'Accept':     'application/json',
};

const AFRICAN_COUNTRIES = [
  'nigeria','kenya','south africa','ghana','rwanda','ethiopia','egypt',
  'uganda','tanzania','morocco','senegal','cameroon','ivory coast',
  "côte d'ivoire",'zambia','zimbabwe','botswana','namibia','mozambique',
  'algeria','tunisia','angola','africa',
];

const jobLocationIsAfrican = (job) => {
  const fields = [job.country, job.city].filter(Boolean).map(s => s.toLowerCase());
  return fields.some(f => AFRICAN_COUNTRIES.some(c => f.includes(c)));
};

// A job's `country` field being African does NOT mean a Nigerian can do it —
// a "remote" role can still be scoped to a specific country's market/
// licensing (e.g. a Senegal-licensed telemedicine doctor, a Kenya-only sales
// role). Only accept a job as Nigeria-eligible if its country is explicitly
// Nigeria, or the listing carries no country restriction at all (truly
// global remote).
const jobIsNigeriaEligible = (job) => {
  const country = (job.country || '').toLowerCase().trim();
  return !country || country === 'nigeria';
};

// ── GENERIC WORKABLE BOARD FETCHER ────────────────────────────────────────────
// opts: { account, sourceKey, sourceName, geoMode, logTag }
// geoMode: 'none'            — every job on this board is already Nigeria-based,
//                               no geo filter needed
//          'nigeria-only'    — mixed-country board; only keep jobs whose
//                               country is explicitly Nigeria (or unspecified)
//          'per-job-africa'  — mixed board; only keep jobs whose country/city
//                               mentions an African country
const fetchWorkableBoard = async (opts) => {
  const { account, sourceKey, sourceName, geoMode = 'none', logTag } = opts;
  const apiUrl = `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(account)}?details=true`;

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📡 ${sourceName.toUpperCase()} FETCHER (Workable)`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    rawFetched: 0, notRemote: 0, geoFiltered: 0, preFilterFailed: 0,
    validationPassed: 0, validationFailed: 0,
  };

  let jobs = [];
  try {
    const res = await axios.get(apiUrl, { timeout: TIMEOUT, headers: HEADERS });
    jobs = res.data?.jobs || [];
  } catch (e) {
    console.error(`  [${logTag}] ❌ Failed to fetch ${sourceName} board: ${e.message}`);
    return [];
  }

  stats.rawFetched = jobs.length;
  console.log(`  [${logTag}] Fetched ${jobs.length} raw listings`);

  const allNormalized = [];

  for (const job of jobs) {
    // Strictly remote only — reject Hybrid/OnSite/unspecified
    if (job.telecommuting !== true) {
      stats.notRemote++;
      continue;
    }

    if (geoMode === 'per-job-africa' && !jobLocationIsAfrican(job)) {
      stats.geoFiltered++;
      continue;
    }
    if (geoMode === 'nigeria-only' && !jobIsNigeriaEligible(job)) {
      stats.geoFiltered++;
      continue;
    }

    const applyLink = job.application_url || job.url || '';
    if (!applyLink) { stats.preFilterFailed++; continue; }

    const descText = (job.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!descText || descText.length < 150) {
      stats.preFilterFailed++;
      console.log(`  [${logTag}] ⚠️  No description: "${job.title}"`);
      continue;
    }

    const titleLow = (job.title || '').toLowerCase().trim();
    if (descText.toLowerCase().trim() === titleLow || descText.length < titleLow.length + 50) {
      stats.preFilterFailed++;
      console.log(`  [${logTag}] ⚠️  Description is just title: "${job.title}"`);
      continue;
    }

    const normalized = norm({
      title:          job.title,
      company:        sourceName,
      description:    job.description || '',
      apply_link:     applyLink,
      source_url:     applyLink,
      type:           job.employment_type || 'Full-time',
      salary_display: '',
      salary_min:     0,
      salary_max:     0,
      currency:       'USD',
      category:       '',
      tags:           [job.department].filter(Boolean),
      location:       job.country || 'Africa Friendly',
      logo:           null,
      date:           job.published_on || new Date().toISOString(),
    }, sourceKey, sourceName, true); // isCurated = true → Tier 1

    if (normalized.title && normalized.company) {
      allNormalized.push(normalized);
    }
  }

  // Tier 1 — skip full validation pipeline (curated source), but still run
  // scam + language + office (hybrid/onsite text detection) as a safety net
  // beyond the structured telecommuting field check above.
  const { scamEngine, languageEngine, officeEngine } = require('./validators');
  const validated = [];

  for (const job of allNormalized) {
    const scam = scamEngine(job.title, job.description);
    if (!scam.pass) { stats.validationFailed++; continue; }
    const lang = languageEngine(job.title, job.description);
    if (!lang.pass) { stats.validationFailed++; continue; }
    const office = officeEngine(job.description, job.title);
    if (!office.pass) { stats.validationFailed++; continue; }
    job.status = 'active';
    validated.push(job);
    stats.validationPassed++;
  }

  // ── EXPIRE FILLED JOBS ──────────────────────────────────────────────────────
  // IMPORTANT: build freshUrls from EVERY job the source currently lists (the
  // raw `jobs` array), not just the ones that passed our remote/geo/quality
  // filters. A job that's still genuinely live on the source but happens to
  // be on-site or scoped to another country is NOT expired/filled — it's
  // just ineligible for VipRemota right now. Only mark a DB job expired when
  // it has actually disappeared from the source entirely.
  let expiredCount = 0;
  try {
    const freshUrls = new Set(
      jobs.map(j => (j.application_url || j.url || '').toLowerCase().trim()).filter(Boolean)
    );

    const { data: dbJobs, error: dbErr } = await supabase
      .from('jobs')
      .select('id, title, company, source_url')
      .eq('source', sourceKey)
      .in('status', ['active', 'draft']);

    if (!dbErr && dbJobs && dbJobs.length > 0) {
      const toExpire = dbJobs.filter(j => j.source_url && !freshUrls.has(j.source_url.toLowerCase().trim()));

      if (toExpire.length > 0) {
        const expireIds = toExpire.map(j => j.id);
        const { error: expErr } = await supabase
          .from('jobs')
          .update({ status: 'expired' })
          .in('id', expireIds);

        if (!expErr) {
          expiredCount = toExpire.length;
          console.log(`  [${logTag}] 🗑️  Expired ${expiredCount} filled/closed jobs`);
        }
      }
    }
  } catch (expireErr) {
    console.error(`  [${logTag}] ⚠️  Expiry check failed:`, expireErr.message);
  }

  console.log(`\n  [${logTag}] ✅ ${sourceName.toUpperCase()} SUMMARY:`);
  console.log(`       Raw fetched:      ${stats.rawFetched}`);
  console.log(`       Not remote skip:  ${stats.notRemote} (hybrid/onsite/unspecified)`);
  if (geoMode === 'per-job-africa') console.log(`       Non-African skip: ${stats.geoFiltered}`);
  if (geoMode === 'nigeria-only')   console.log(`       Non-Nigeria skip: ${stats.geoFiltered}`);
  console.log(`       Pre-filter fail:  ${stats.preFilterFailed}`);
  console.log(`       Validation pass:  ${stats.validationPassed} (→ active)`);
  console.log(`       Validation fail:  ${stats.validationFailed} (→ discarded)`);
  console.log(`       Jobs expired:     ${expiredCount} (filled/closed on source)`);
  console.log(`       Ready for dedup:  ${validated.length}`);

  return validated;
};

module.exports = { fetchWorkableBoard, jobLocationIsAfrican, jobIsNigeriaEligible, AFRICAN_COUNTRIES };
