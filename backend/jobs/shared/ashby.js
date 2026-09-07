'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Shared Ashby Fetch Helper
//
// Ashby's public "posting-api" job-board endpoint has an identical JSON shape
// across every company that uses it — this module holds the fetch/quality/
// validation/expiry mechanics common to every Ashby-hosted source so each
// per-company fetcher file (scalearmy.js, talentsafari.js, etc.) only needs
// to declare its own board name + geo-eligibility mode.
//
// GEO MODES:
//   'blanket-africa'  — trust the whole board (confirmed, via manual research,
//                        that this employer/agency broadly hires across Africa)
//   'per-job-africa'  — mixed board (agency serves multiple regions); only
//                        keep individual jobs whose location/address/
//                        secondaryLocations mention an African country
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

// Checks a job's location, address, and secondaryLocations fields for any
// African country mention — used in 'per-job-africa' mode.
const jobLocationIsAfrican = (job) => {
  const fields = [
    job.location,
    job.address?.postalAddress?.addressCountry,
    ...(Array.isArray(job.secondaryLocations) ? job.secondaryLocations.map(l =>
      l.location || l.address?.postalAddress?.addressCountry || ''
    ) : []),
  ].filter(Boolean).map(s => s.toLowerCase());

  return fields.some(f => AFRICAN_COUNTRIES.some(c => f.includes(c)));
};

// ── SALARY EXTRACTOR ─────────────────────────────────────────────────────────
// Ashby compensation summaries are clean structured strings, e.g.
// "$1.5K – $2.3K per month" or "$36K – $48K per year".
const extractSalary = (compensation) => {
  const text = compensation?.compensationTierSummary || compensation?.summaryComponents?.[0]?.summary || '';
  if (!text) return { salary_display: '', salary_min: 0, salary_max: 0 };

  const rangeMatch = text.match(/\$(\d[\d,.]*)\s*[kK]?\s*[-–—]\s*\$?(\d[\d,.]*)\s*[kK]?/);
  if (!rangeMatch) return { salary_display: '', salary_min: 0, salary_max: 0 };

  const parseVal = (s) => {
    const n = parseFloat(s.replace(/,/g, ''));
    return text.toLowerCase().includes('k') || n < 100 ? n * 1000 : n;
  };
  const isAnnual = /per\s*year|\/\s*yr|annual/i.test(text);
  const toMonthly = n => isAnnual ? Math.round(n / 12) : Math.round(n);

  return {
    salary_display: text.trim(),
    salary_min: toMonthly(parseVal(rangeMatch[1])),
    salary_max: toMonthly(parseVal(rangeMatch[2])),
  };
};

// ── GENERIC ASHBY BOARD FETCHER ───────────────────────────────────────────────
// opts: { boardName, sourceKey, sourceName, geoMode, logTag }
const fetchAshbyBoard = async (opts) => {
  const { boardName, sourceKey, sourceName, geoMode, logTag } = opts;
  const apiUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardName)}?includeCompensation=true`;

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📡 ${sourceName.toUpperCase()} FETCHER (Ashby)`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    rawFetched: 0, geoFiltered: 0, notRemote: 0, preFilterFailed: 0,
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
    if (job.isListed === false) { stats.preFilterFailed++; continue; }

    // Strictly remote only — reject Hybrid/OnSite. Prefer the structured
    // workplaceType field (authoritative when present); if a board doesn't
    // populate it at all, fall back to isRemote === true. Either an explicit
    // non-remote workplaceType OR isRemote === false is a hard reject.
    const workplace = (job.workplaceType || '').toLowerCase();
    const isStrictlyRemote = workplace ? workplace === 'remote' : job.isRemote === true;
    if (!isStrictlyRemote) {
      stats.notRemote++;
      continue;
    }
    if (!job.jobUrl) { stats.preFilterFailed++; continue; }

    if (geoMode === 'per-job-africa' && !jobLocationIsAfrican(job)) {
      stats.geoFiltered++;
      continue;
    }

    const descText = (job.descriptionPlain || (job.descriptionHtml || '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ').trim();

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

    const salary = extractSalary(job.compensation);
    const normalized = norm({
      title:          job.title,
      company:        sourceName,
      description:    job.descriptionHtml || job.descriptionPlain || '',
      apply_link:     job.applyUrl || job.jobUrl || '',
      source_url:     job.jobUrl || '',
      type:           job.employmentType || 'Full-time',
      salary_display: salary.salary_display,
      salary_min:     salary.salary_min,
      salary_max:     salary.salary_max,
      currency:       'USD',
      category:       '',
      tags:           [job.department, job.team].filter(Boolean),
      location:       geoMode === 'blanket-africa' ? 'Africa Friendly' : (job.location || 'Africa Friendly'),
      logo:           null,
      date:           job.publishedAt || new Date().toISOString(),
    }, sourceKey, sourceName, true); // isCurated = true → Tier 1

    if (normalized.title && normalized.company) {
      allNormalized.push(normalized);
    }
  }

  // Tier 1 — skip full validation pipeline (curated source), but still run
  // scam + language + office (hybrid/onsite text detection). The workplaceType
  // field check above catches structured mistagging; this catches a job
  // tagged "Remote" whose actual description still requires office days.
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
    const freshUrls = new Set(jobs.map(j => (j.jobUrl || '').toLowerCase().trim()).filter(Boolean));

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
  console.log(`       Pre-filter fail:  ${stats.preFilterFailed}`);
  console.log(`       Validation pass:  ${stats.validationPassed} (→ active)`);
  console.log(`       Validation fail:  ${stats.validationFailed} (→ discarded)`);
  console.log(`       Jobs expired:     ${expiredCount} (filled/closed on source)`);
  console.log(`       Ready for dedup:  ${validated.length}`);

  return validated;
};

module.exports = { fetchAshbyBoard, jobLocationIsAfrican, extractSalary, AFRICAN_COUNTRIES };
