'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Job Fetch Orchestrator
//
// This is the master controller that:
//   1. Calls all active fetchers (one per source platform)
//   2. Merges results
//   3. Deduplicates against DB + within-run
//   4. Inserts survivors into Supabase
//   5. Expires old jobs
//   6. Logs a summary to site_settings
//
// TO ADD A NEW SOURCE:
//   1. Build fetchers/{sourceName}.js
//   2. import it here
//   3. Add it to the FETCHERS array with its tier
//   That's it — everything else is automatic.
//
// CURRENT SOURCES:
//   ✅ Working Nomads (Tier 3)
//   ✅ Greenhouse (Tier 1 — Global Anywhere filter)
//   ✅ Ashby (Tier 1 — curated worldwide-hiring companies, Global/Worldwide filter)
//   ✅ ScaleArmy (Tier 1 — Ashby, Africa/LATAM/Eastern Europe employer)
//   ✅ Talent Safari (Tier 1 — Ashby, African talent agency, blanket trust)
//   ✅ The Global Talent Co. (Tier 1 — Ashby, per-job African geo filter)
//   ⬜ Remotive (Tier 3)
//   ⬜ RemoteOK (Tier 3)
//   ⬜ Jobicy (Tier 3)
//   ⬜ JSearch (Tier 3)
//   ⬜ Jobspresso (Tier 2)
//   ⬜ WWR (Tier 3)
//   ⬜ Lever (Tier 1)
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../config/db');
const { loadExistingJobs, filterDuplicates, insertJobs, expireOldJobs, expireDurationJobs, expireNoInterestJobs, deleteUnappliedExpiredJobs } = require('./shared/deduplicator');

// ── FETCHER IMPORTS ───────────────────────────────────────────────────────────
// Add new fetchers here as you build them
const { fetchWorkingNomads }     = require('./fetchers/workingNomads');
const { fetchGreenhouse }        = require('./fetchers/greenhouse');
const { fetchScaleArmy }         = require('./fetchers/scalearmy');
const { fetchTalentSafari }      = require('./fetchers/talentsafari');
const { fetchTheGlobalTalentCo } = require('./fetchers/theglobaltalentco');
const { fetchJSearchIndeed }     = require('./fetchers/jsearchIndeed');
// Re-enabled as a LEADS-only source (writes to job_leads, never inserts into
// jobs directly) - the "Quick Apply" button's actual destination (stay on
// remote.com vs hand off to the employer's real ATS) is decided by
// client-side JS per employer, invisible to server-side scraping, so an
// admin has to click through and verify each one personally. See remoteCom.js.
const { fetchRemoteCom }         = require('./fetchers/remoteCom');
// Leads-only, same reasoning as remoteCom.js - see realWorkFromAnywhere.js
const { fetchRealWorkFromAnywhere } = require('./fetchers/realWorkFromAnywhere');
// Leads-only, but for a different reason than remoteCom.js: remote.io is
// entirely client-side rendered (a plain HTTP fetch can't reach more than
// its newest ~20 jobs, verified live), so this one runs a headless browser
// instead. Its real Apply link IS visible once rendered though (usually the
// employer's actual ATS, e.g. Greenhouse/Ashby) - still leads-only so an
// admin looks at each one first, same bar every source here holds to. See
// fetchers/remoteIo.js.
const { fetchRemoteIo } = require('./fetchers/remoteIo');
// Tier 1 - auto-publish. Uses a headless browser only to mint a fresh
// search nonce from the homepage (WAF-blocked to plain requests) - the
// actual paginated search + every job's own page load fine via plain HTTP.
// Verified live that the site's own "Worldwide" region tag is unreliable
// (found UK-only jobs tagged worldwide and vice versa), so this
// independently re-checks each candidate's own Location text (same trust
// bar as Greenhouse/Ashby) before accepting it, and apply links verified
// live to point straight at the employer's own real ATS. See
// fetchers/euRemoteJobs.js.
const { fetchEuRemoteJobs } = require('./fetchers/euRemoteJobs');
// const { fetchRemotive }   = require('./fetchers/remotive');
// const { fetchRemoteOK }   = require('./fetchers/remoteok');
// const { fetchJobicy }     = require('./fetchers/jobicy');
// const { fetchJSearch }    = require('./fetchers/jsearch');
// const { fetchJobspresso } = require('./fetchers/jobspresso');
// const { fetchWWR }        = require('./fetchers/wwr');
// const { fetchGreenhouse } = require('./fetchers/greenhouse');
// const { fetchLever }      = require('./fetchers/lever');
// Tier 1 - curated list of worldwide-hiring Ashby customers, auto-published
// directly (not leads-only) - Ashby's own job page IS the employer's real
// apply form, verified when Ashby lead-Publish support was first added. See
// fetchers/ashby.js for the full "why auto-publish" reasoning and the
// worldwide-location filter (only "global"/"worldwide" is trusted).
const { fetchAshby } = require('./fetchers/ashby');
// Tier 1 - Breezy HR ATS. 20four7VA (a real VA staffing agency, not a leads
// aggregator) publishes a clean public JSON feed with a structured worldwide
// flag on each posting - same trust level as Greenhouse/Ashby, so this
// auto-publishes directly. See fetchers/breezy.js.
const { fetchBreezy } = require('./fetchers/breezy');
// Tier 1 - BruntWork is the real employer-of-record itself (remote staffing
// agency), its own /apply form IS the real application, same trust level as
// Breezy. No geo/nationality restriction found on any listing (verified live
// against 5+ postings) - only a per-job client-timezone schedule, which is
// why this fetcher injects a bolded Nigeria-time conversion note into the
// description instead of filtering anything out. See fetchers/bruntwork.js.
const { fetchBruntwork } = require('./fetchers/bruntwork');

// ── FETCHER REGISTRY ──────────────────────────────────────────────────────────
// Each entry: { name, fn, tier }
// tier: 1 = curated ATS, 2 = hand-curated, 3 = aggregator
const FETCHERS = [
  { name: 'WorkingNomads',      fn: fetchWorkingNomads,      tier: 3 },
  { name: 'Greenhouse',         fn: fetchGreenhouse,         tier: 1 },
  { name: 'Ashby',              fn: fetchAshby,               tier: 1 },
  { name: 'Breezy',             fn: fetchBreezy,              tier: 1 },
  { name: 'ScaleArmy',          fn: fetchScaleArmy,          tier: 1 },
  { name: 'TalentSafari',       fn: fetchTalentSafari,       tier: 1 },
  { name: 'TheGlobalTalentCo',  fn: fetchTheGlobalTalentCo,  tier: 1 },
  { name: 'InternationalRemote', fn: fetchJSearchIndeed,     tier: 3 },
  { name: 'RemoteComLeads',      fn: fetchRemoteCom,          tier: 3 }, // leads-only, see remoteCom.js
  { name: 'RealWorkFromAnywhereLeads', fn: fetchRealWorkFromAnywhere, tier: 3 }, // leads-only, see realWorkFromAnywhere.js
  { name: 'RemoteIoLeads',       fn: fetchRemoteIo,           tier: 3 }, // leads-only (headless-browser), see remoteIo.js
  { name: 'EuRemoteJobs',        fn: fetchEuRemoteJobs,       tier: 1 }, // auto-publish (headless-browser for nonce only), see euRemoteJobs.js
  { name: 'BruntWork',           fn: fetchBruntwork,          tier: 1 }, // auto-publish (headless-browser, own ATS), see bruntwork.js
  // { name: 'Remotive',      fn: fetchRemotive,      tier: 3 },
  // { name: 'RemoteOK',      fn: fetchRemoteOK,      tier: 3 },
  // { name: 'Jobicy',        fn: fetchJobicy,        tier: 3 },
  // { name: 'JSearch',       fn: fetchJSearch,       tier: 3 },
  // { name: 'Jobspresso',    fn: fetchJobspresso,    tier: 2 },
  // { name: 'WWR',           fn: fetchWWR,           tier: 3 },
  // { name: 'Greenhouse',    fn: fetchGreenhouse,    tier: 1 },
  // { name: 'Lever',         fn: fetchLever,         tier: 1 },
  // { name: 'Ashby',         fn: fetchAshby,         tier: 1 },
];

// ── MAIN PIPELINE ─────────────────────────────────────────────────────────────
const runJobFetch = async () => {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   VipRemota Job Intelligence Engine          ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log(`⏰ ${new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })} WAT`);
  console.log(`📡 Active fetchers: ${FETCHERS.map(f => f.name).join(', ')}`);

  const t0    = Date.now();
  const stats = {
    fetched:    0,
    duplicates: 0,
    inserted:   0,
    errors:     0,
    expired:    0,
    bySource:   {},
  };

  // ── STEP 1: Run all fetchers (in parallel — each is independent) ─────────
  console.log('\n═══════════════════════════════════════════════');
  console.log('STEP 1 — Fetching from all sources');
  console.log('═══════════════════════════════════════════════');

  const results = await Promise.allSettled(
    FETCHERS.map(f => f.fn())
  );

  // Collect results, log failures
  const allJobs = [];
  results.forEach((result, i) => {
    const { name } = FETCHERS[i];
    if (result.status === 'rejected') {
      console.error(`❌ ${name} fetcher crashed:`, result.reason?.message || result.reason);
      stats.bySource[name] = { fetched: 0, inserted: 0, error: true };
    } else {
      const jobs = result.value || [];
      console.log(`✅ ${name}: ${jobs.length} jobs ready`);
      stats.bySource[name] = { fetched: jobs.length, inserted: 0 };
      allJobs.push(...jobs);
    }
  });

  stats.fetched = allJobs.length;
  console.log(`\n📊 Total fetched across all sources: ${stats.fetched}`);

  if (allJobs.length === 0) {
    console.log('⚠️  No jobs fetched — pipeline complete (nothing to insert)');
    return stats;
  }

  // ── STEP 2: Load existing jobs from DB for dedup ─────────────────────────
  console.log('\n═══════════════════════════════════════════════');
  console.log('STEP 2 — Deduplication');
  console.log('═══════════════════════════════════════════════');

  const existingSet  = await loadExistingJobs();
  const inMemorySet  = new Set();

  const { unique, dupCount } = filterDuplicates(allJobs, existingSet, inMemorySet);
  stats.duplicates = dupCount;

  console.log(`🔍 Dedup results: ${unique.length} unique | ${dupCount} duplicates removed`);

  if (unique.length === 0) {
    console.log('ℹ️  All jobs already exist in DB — nothing new to insert');
    await expireOldJobs();
    await expireDurationJobs();
    await expireNoInterestJobs();
    await deleteUnappliedExpiredJobs();
    try {
      const { runAllHealthChecks } = require('./shared/sourcePolicy');
      await runAllHealthChecks();
    } catch (e) { console.error('⚠️  Source health check step failed:', e.message); }
    try {
      const { recategorizeAllJobs } = require('./shared/categorizer');
      const catResult = await recategorizeAllJobs();
      stats.categoriesChecked   = catResult.checked;
      stats.categoriesReassigned = catResult.changed;
    } catch (e) { console.error('⚠️  Smart category sweep failed:', e.message); }
    return stats;
  }

  // ── STEP 3: Insert unique jobs ────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════');
  console.log('STEP 3 — Inserting into database');
  console.log('═══════════════════════════════════════════════');
  console.log(`💾 Inserting ${unique.length} unique jobs...`);

  const { inserted, errors, rejectedByPolicy } = await insertJobs(unique);
  stats.inserted        = inserted;
  stats.errors          = errors;
  stats.rejectedByPolicy = rejectedByPolicy || 0;

  // Update per-source inserted counts using fetcher name
  const insertedByFetcher = {};
  unique.forEach(j => {
    // Map source key back to fetcher name
    const fetcherName = j.source === 'greenhouse'         ? 'Greenhouse'        :
                        j.source === 'workingnomads'      ? 'WorkingNomads'     :
                        j.source === 'himalayas'          ? 'Himalayas'         :
                        j.source === 'remotive'           ? 'Remotive'          :
                        j.source === 'ashby'              ? 'Ashby'            :
                        j.source === 'breezy'             ? 'Breezy'           :
                        j.source === 'scalearmy'          ? 'ScaleArmy'         :
                        j.source === 'talentsafari'       ? 'TalentSafari'      :
                        j.source === 'theglobaltalentco'  ? 'TheGlobalTalentCo' :
                        j.source === 'jsearch_global'      ? 'InternationalRemote' :
                        j.source_name || j.source || 'Unknown';
    insertedByFetcher[fetcherName] = (insertedByFetcher[fetcherName] || 0) + 1;
  });
  Object.entries(insertedByFetcher).forEach(([name, count]) => {
    if (stats.bySource[name]) stats.bySource[name].inserted = count;
  });

  // ── STEP 4: Expire old jobs ───────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════');
  console.log('STEP 4 — Expiring old jobs');
  console.log('═══════════════════════════════════════════════');
  stats.expired = await expireOldJobs();
  stats.expiredByDuration = await expireDurationJobs();
  stats.expiredByNoInterest = await expireNoInterestJobs();
  const { deleted, kept } = await deleteUnappliedExpiredJobs();
  stats.deletedUnapplied = deleted;
  stats.keptExpiredWithHistory = kept;

  // ── STEP 4b: Source access health check ───────────────────────────────────
  // Re-verifies every currently-approved source is still free-to-access; if
  // one now shows subscription/paywall language, it's disabled immediately
  // (see sourcePolicy.js runAllHealthChecks/runHealthCheck).
  try {
    const { runAllHealthChecks } = require('./shared/sourcePolicy');
    const healthResults = await runAllHealthChecks();
    const newlyGated = healthResults.filter(r => r.outcome === 'newly_gated');
    if (newlyGated.length) console.error(`🚨 ${newlyGated.length} source(s) newly gated this cycle:`, newlyGated.map(r => r.sourceKey).join(', '));
  } catch (e) {
    console.error('⚠️  Source health check step failed:', e.message);
  }

  // ── STEP 4c: Smart category sweep ─────────────────────────────────────────
  // Re-checks EVERY job on the platform (not just what this run inserted)
  // against its title+description and fixes the category if it's wrong,
  // however long it's been sitting there or how it originally got in - see
  // jobs/shared/categorizer.js for the keyword+AI two-tier logic.
  try {
    const { recategorizeAllJobs } = require('./shared/categorizer');
    const catResult = await recategorizeAllJobs();
    stats.categoriesChecked   = catResult.checked;
    stats.categoriesReassigned = catResult.changed;
  } catch (e) {
    console.error('⚠️  Smart category sweep failed:', e.message);
  }

  // ── STEP 5: Log summary to site_settings ─────────────────────────────────
  const duration = Math.round((Date.now() - t0) / 1000);

  const sourceBreakdown = Object.entries(stats.bySource)
    .map(([name, s]) => `${name}:${s.inserted}/${s.fetched}`)
    .join(' | ');

  const summary =
    `${new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })} WAT | ` +
    `Fetched:${stats.fetched} Unique:${unique.length} Inserted:${stats.inserted} ` +
    `Dups:${stats.duplicates} Expired:${stats.expired} (${duration}s) | ` +
    `Sources: ${sourceBreakdown}`;

  await supabase
    .from('site_settings')
    .upsert({ key: 'last_job_fetch', value: summary }, { onConflict: 'key' });

  // ── FINAL REPORT ──────────────────────────────────────────────────────────
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   PIPELINE COMPLETE                          ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log(`📊 Fetched:    ${stats.fetched}`);
  console.log(`🔍 Duplicates: ${stats.duplicates} removed`);
  console.log(`💾 Inserted:   ${stats.inserted}`);
  console.log(`🗑️  Expired:    ${stats.expired}`);
  console.log(`⏱️  Duration:   ${duration}s`);
  console.log(`\n📡 By source:`);
  Object.entries(stats.bySource).forEach(([name, s]) => {
    const status = s.error ? '❌ ERROR' : `✅ ${s.inserted} inserted / ${s.fetched} fetched`;
    console.log(`   ${name.padEnd(20)} ${status}`);
  });
  console.log(`\n📝 ${summary}`);

  return stats;
};

module.exports = { runJobFetch };