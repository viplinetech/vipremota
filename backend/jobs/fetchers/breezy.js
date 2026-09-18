'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Breezy HR ATS Fetcher
//
// Source:  https://{company}.breezy.hr/json
// Type:    Tier 1 — Curated ATS (no auth required, public JSON endpoint)
//
// WHY THIS EXISTS:
//   20four7VA (a real VA/remote-staffing agency, not a job-board aggregator)
//   runs its careers page on Breezy HR, which serves a clean public JSON feed
//   of every open posting at https://{company}.breezy.hr/json - each entry
//   already carries a structured location.country.id, e.g. "worldwide" with
//   remote_details.value === "remote", exactly the same kind of clean binary
//   worldwide signal Greenhouse's "Global Anywhere" tag gives us. Verified
//   live: 94 of 98 open 20four7VA roles are tagged this way.
//
//   20four7VA is itself the employer doing the hiring (a staffing agency
//   placing VAs with its own clients), so the apply link goes straight to
//   their own real application page - same trust level as any other Tier 1
//   curated ATS company, not a re-post or lead.
//
// EXCLUDED ON PURPOSE:
//   Postings whose title contains "For Pooling Purposes" are open-ended
//   talent-pool listings, not a specific live vacancy - skipped below.
//
// ATTRIBUTION:
//   source_name = 'Breezy HR ({company})'
//   attribution = 'Originally posted on {company} via Breezy HR'
//   source_url  = direct link to the job on the company's Breezy board
// ─────────────────────────────────────────────────────────────────────────────

const axios    = require('axios');
const cheerio  = require('cheerio');
const { norm }                = require('../shared/normalizer');
const supabase                = require('../../config/db');

const SOURCE_KEY = 'breezy';
const TIMEOUT    = 15000;
const DELAY_MS   = 200;

const sleep = ms => new Promise(r => setTimeout(r, ms));

const HEADERS = {
  'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)',
  'Accept':     'application/json',
};

// ── CURATED COMPANY LIST ──────────────────────────────────────────────────────
// board_token = the subdomain used in https://{token}.breezy.hr/json
const COMPANIES = [
  { name: '20four7VA', token: '20four7va' },
  // Batch 2 found via web search + live-verified against the /json endpoint
  { name: 'LauLau Offshore & Nearshore Staffing', token: 'laulau' },
  { name: 'Veta Virtual',      token: 'veta-virtual-inc' },
  { name: 'FreeUp',            token: 'freeeup' },
  { name: 'Inside Out VA',     token: 'insideoutva' },      // 0 open worldwide roles at verification time, kept for future postings (confirmed real agency)
  { name: 'Sirius Support',    token: 'sirius-support' },   // same as above
];

// ── WORLDWIDE LOCATION CHECK ──────────────────────────────────────────────────
// Breezy's own structured field is the trust signal here - no string guessing
// needed the way Greenhouse's free-text location requires.
const isWorldwideJob = (job) => {
  const country = job.location?.country?.id || '';
  const isRemote = job.location?.is_remote === true;
  return country === 'worldwide' && isRemote;
};

const isPoolingListing = (title = '') => /for pooling purposes/i.test(title);

// Same title-level geo reject list used by greenhouse.js/ashby.js - kept
// identical on purpose so a role that would be rejected there is rejected
// here too, even though Breezy's own location field is already trustworthy.
const TITLE_GEO_REJECT = [
  'ukraine','poland','france','germany','japan','india','brazil','mexico',
  'spain','italy','netherlands','sweden','norway','denmark','finland',
  'israel','singapore','australia','canada','egypt','south africa',
  'kenya','ghana','turkey','russia','china','korea','taiwan','hong kong',
  'new zealand','united states','united kingdom','great britain',
  'new york','los angeles','san francisco','chicago','seattle','boston',
  'dallas','houston','atlanta','miami','denver','austin','phoenix',
  'nashville','bay area','silicon valley','washington dc','washington d.c.',
  'london','berlin','paris','amsterdam','toronto','sydney','dubai','tokyo',
  'emea','latam','apac','dach','nordics','benelux','mena',
  'north america only','latin america only','europe only','us only','uk only',
];

const titlePassesGeoFilter = (title = '') => {
  const ttl = title.toLowerCase();
  return !TITLE_GEO_REJECT.some(geo => ttl.includes(geo));
};

// ── FETCH SINGLE COMPANY ──────────────────────────────────────────────────────
const fetchCompany = async (company) => {
  try {
    const url = `https://${company.token}.breezy.hr/json`;
    const res = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    const jobs = Array.isArray(res.data) ? res.data : [];

    const worldwide = jobs.filter(isWorldwideJob);
    return { company: company.name, token: company.token, jobs: worldwide, total: jobs.length };
  } catch (e) {
    if (e.response?.status === 404) {
      return { company: company.name, token: company.token, jobs: [], total: 0, skipped: true };
    }
    console.error(`  [BREEZY] ❌ ${company.name}: ${e.message}`);
    return { company: company.name, token: company.token, jobs: [], total: 0, error: e.message };
  }
};

// ── FETCH FULL JOB DETAIL ─────────────────────────────────────────────────────
// The listing JSON has no description field - it only lives on the plain,
// server-rendered HTML job page (verified live: no separate JSON endpoint
// exists for a single posting), so this scrapes the `.description` block.
const fetchJobDetail = async (job) => {
  try {
    const res = await axios.get(job.url, { timeout: TIMEOUT, headers: HEADERS });
    const $ = cheerio.load(res.data);
    return $('.description').first().html() || '';
  } catch (e) {
    return '';
  }
};

// ── NORMALIZE BREEZY JOB ──────────────────────────────────────────────────────
const normalizeJob = (raw, description, companyName) => {
  return norm({
    title:          raw.name,
    company:        companyName,
    description:    description || raw.name,
    apply_link:     raw.url || '',
    source_url:     raw.url || '',
    type:           raw.type?.name || 'Contract',
    salary_display: raw.salary || '',
    salary_min:     0,
    salary_max:     0,
    currency:       'USD',
    category:       '', // Let detectCategory() in normalizer assign correct VipRemota category
    tags:           [],
    location:       'Worldwide',
    logo:           raw.company?.logo_url || null,
    date:           raw.published_date || new Date().toISOString(),
  }, SOURCE_KEY, `Breezy HR (${companyName})`, true); // isCurated = true → Tier 1
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
const fetchBreezy = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 BREEZY HR FETCHER');
  console.log(`   Checking ${COMPANIES.length} companies for worldwide-remote jobs...`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    companies:        COMPANIES.length,
    companiesActive:  0,
    companiesSkipped: 0,
    rawWorldwide:     0,
    poolingSkipped:   0,
    preFilterFailed:  0,
    validationPassed: 0,
    validationFailed: 0,
  };

  const allNormalized = [];

  for (let i = 0; i < COMPANIES.length; i++) {
    const company = COMPANIES[i];
    const result = await fetchCompany(company);

    if (result.skipped) {
      stats.companiesSkipped++;
    } else if (result.jobs.length > 0) {
      stats.companiesActive++;
      stats.rawWorldwide += result.jobs.length;
      console.log(`  [BREEZY] ✅ ${company.name}: ${result.jobs.length} worldwide jobs (of ${result.total} total)`);

      for (const job of result.jobs) {
        if (isPoolingListing(job.name || '')) {
          stats.poolingSkipped++;
          continue;
        }
        if (!titlePassesGeoFilter(job.name || '')) {
          stats.preFilterFailed++;
          continue;
        }
        if (!job.url) {
          stats.preFilterFailed++;
          continue;
        }

        // eslint-disable-next-line no-await-in-loop
        const description = await fetchJobDetail(job);
        await sleep(DELAY_MS);

        const descText = (description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!descText || descText.length < 100) {
          stats.preFilterFailed++;
          console.log(`  [BREEZY] ⚠️  No description: "${job.name}" @ ${company.name}`);
          continue;
        }

        const normalized = normalizeJob(job, description, company.name);
        if (normalized.title && normalized.company) {
          allNormalized.push(normalized);
        }
      }
    }

    if (i < COMPANIES.length - 1) await sleep(DELAY_MS);
  }

  // Tier 1 — skip full validation pipeline (curated companies), just scam + language
  const { scamEngine, languageEngine } = require('../shared/validators');
  const validated = [];

  for (const job of allNormalized) {
    const scam = scamEngine(job.title, job.description);
    if (!scam.pass) { stats.validationFailed++; continue; }
    const lang = languageEngine(job.title, job.description);
    if (!lang.pass) { stats.validationFailed++; continue; }
    job.status = 'active';
    validated.push(job);
    stats.validationPassed++;
  }

  // ── EXPIRE FILLED JOBS ────────────────────────────────────────────────────
  let expiredCount = 0;
  try {
    const freshUrls = new Set(allNormalized.map(j => (j.source_url||'').toLowerCase().trim()).filter(Boolean));
    const { data: dbJobs, error: dbErr } = await supabase
      .from('jobs')
      .select('id, title, company, source_url')
      .eq('source', 'breezy')
      .in('status', ['active', 'draft']);

    if (!dbErr && dbJobs && dbJobs.length > 0) {
      const toExpire = dbJobs.filter(j => j.source_url && !freshUrls.has(j.source_url.toLowerCase().trim()));
      if (toExpire.length > 0) {
        const expireIds = toExpire.map(j => j.id);
        const { error: expErr } = await supabase.from('jobs').update({ status: 'expired' }).in('id', expireIds);
        if (!expErr) {
          expiredCount = toExpire.length;
          console.log(`  [BREEZY] 🗑️  Expired ${expiredCount} filled/closed jobs`);
        }
      }
    }
  } catch (expireErr) {
    console.error('  [BREEZY] ⚠️  Expiry check failed:', expireErr.message);
  }

  console.log(`\n  [BREEZY] ✅ BREEZY SUMMARY:`);
  console.log(`       Companies checked:   ${stats.companies}`);
  console.log(`       Companies with jobs: ${stats.companiesActive}`);
  console.log(`       Companies skipped:   ${stats.companiesSkipped} (no board / 404)`);
  console.log(`       Raw worldwide jobs:  ${stats.rawWorldwide}`);
  console.log(`       Pooling listings skipped: ${stats.poolingSkipped}`);
  console.log(`       Pre-filter fail:     ${stats.preFilterFailed}`);
  console.log(`       Validation pass:     ${stats.validationPassed} (→ active)`);
  console.log(`       Validation fail:     ${stats.validationFailed} (→ discarded)`);
  console.log(`       Jobs expired:        ${expiredCount} (filled/closed on source)`);
  console.log(`       Ready for dedup:     ${validated.length}`);

  return validated;
};

module.exports = { fetchBreezy };
