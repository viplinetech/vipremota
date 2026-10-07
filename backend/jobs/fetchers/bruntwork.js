'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — BruntWork Fetcher
//
// Source:  https://www.bruntworkcareers.co/jobs
// Type:    Tier 1 — auto-publish. BruntWork is the real employer-of-record
//          itself (a remote-staffing agency), not an aggregator pointing
//          elsewhere — its own "Apply Now" button (/jobs/{id}/apply) IS the
//          real application form, same trust level as Breezy's 20four7VA.
//
// WHY /search INSTEAD OF /jobs, AND WHY PLAIN HTTP NOT THE RENDERED DOM:
//   /jobs is only a small curated "featured" subset (16 cards at time of
//   writing). The real full board is /search, which embeds EVERY open job's
//   id + title directly as real server-rendered <a href="/jobs/{id}"> cards
//   in the raw HTML of a plain GET - confirmed live at 701 distinct listings
//   (stable after scrolling - not paginated/lazy), no browser needed at all
//   for this step. So this scrapes id+title straight out of the raw HTML via
//   regex (plain axios) instead of either trusting /jobs' incomplete DOM or
//   paying for a Puppeteer render just to read a list that's already there.
//
// WHY NEW-ONLY FILTERING HAPPENS BEFORE THE EXPENSIVE STEP:
//   ~700 listings is too many to re-render with Puppeteer on every twice-
//   daily cron run. Since each job's apply_link (/jobs/{id}/apply) is
//   deterministic from its id alone, this builds candidates from the cheap
//   listing pass and runs them through the same filterOutExistingJobs()
//   used by the leads fetchers BEFORE opening a single detail page - so a
//   steady-state run only pays the Puppeteer cost for genuinely new
//   postings, not the entire board every time. HARD_MAX_NEW_PER_RUN caps a
//   single run's worth of brand-new detail fetches (e.g. right after this
//   fetcher is first enabled, when ~700 are "new" at once) - any excess
//   rolls over to the next run rather than blocking the whole pipeline.
//
// WHY DETAIL PAGES STILL NEED A HEADLESS BROWSER (verified live):
//   Unlike the listing, a plain GET of /jobs/{id} does NOT embed the job
//   description anywhere in its raw HTML - it's fetched client-side after
//   mount. robots.txt disallows /api/ (the internal endpoint that call
//   hits) for all bots except LinkedIn's, so this renders each /jobs/{id}
//   page with Puppeteer instead, same as a real visitor's browser - never
//   touches /api/ directly.
//
// WHY NO GEO FILTER IS APPLIED (verified live against 5+ real listings):
//   Unlike most sources here, BruntWork does not restrict by country or
//   nationality at all — every listing's only real constraint is the
//   CLIENT'S work-hours timezone (e.g. "Houston, TX Central Time, 9am-6pm",
//   "AWST - 4 hours per day"), not an eligibility gate. So every job is
//   genuinely open to a Nigerian applicant; what varies is whether the
//   required hours are livable from Nigeria. Hence the Nigeria-time
//   conversion note below — this is the ONE thing worth surfacing per job
//   that a plain geo filter can't capture, so it's injected directly into
//   the description instead of silently dropping the schedule info.
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const { norm } = require('../shared/normalizer');
const { filterOutExistingJobs } = require('../shared/existingJobsFilter');

const SOURCE_KEY     = 'bruntwork';
const SOURCE_NAME    = 'BruntWork';
const BASE_URL       = 'https://www.bruntworkcareers.co';
const LIST_URL       = `${BASE_URL}/search`;
const NAV_TIMEOUT_MS = 30000;
const SETTLE_MS      = 1200;
const DELAY_MS       = 400;  // politeness delay between detail-page visits
const HARD_MAX_NEW_PER_RUN = 150; // caps a single run's worth of brand-new detail fetches — see file header

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── NIGERIA TIME-ZONE NOTE (BruntWork-only customization) ────────────────────
// Nigeria (WAT) is a fixed UTC+1 year-round, no DST. Best-effort only —
// standard-time offsets, not DST-exact — since this is an advisory note for
// a job seeker, not a payroll calculation. When nothing recognizable is
// found, this returns null and the description is left untouched rather
// than risk stating something wrong.
const NIGERIA_UTC_OFFSET = 1;

// Checked in order, most specific first, so "Eastern Time" doesn't get
// shadowed by a looser later match.
const TZ_PATTERNS = [
  [/\bAWST\b/i, 8], [/\bACST\b/i, 9.5], [/\bACDT\b/i, 10.5],
  [/\bAEDT\b/i, 11], [/\bAEST\b/i, 10],
  [/\bAKST\b/i, -9], [/\bHST\b/i, -10],
  [/\bPacific\s*Time\b/i, -8], [/\bPST\b/i, -8], [/\bPDT\b/i, -7],
  [/\bMountain\s*Time\b/i, -7], [/\bMST\b/i, -7], [/\bMDT\b/i, -6],
  [/\bCentral\s*Time\b/i, -6], [/\bCST\b/i, -6], [/\bCDT\b/i, -5],
  [/\bEastern\s*Time\b/i, -5], [/\bEST\b/i, -5], [/\bEDT\b/i, -4],
  [/\bAtlantic\s*Time\b/i, -4], [/\bAST\b/i, -4],
  [/\bCEST\b/i, 2], [/\bCET\b/i, 1], [/\bBST\b/i, 1],
  [/\bEEST\b/i, 3], [/\bEET\b/i, 2], [/\bSAST\b/i, 2],
  [/\bIST\b/i, 5.5], [/\bPHT\b/i, 8], [/\bSGT\b/i, 8], [/\bPKT\b/i, 5],
  [/\bGMT\b/i, 0], [/\bUTC\b/i, 0],
];

// Common city/state names seen in BruntWork schedules that don't carry an
// explicit abbreviation (e.g. "Boise, Idaho Time", "Houston, TX Central
// Time", "Pickering, Ontario"). Matched only if no abbreviation/phrase above
// already matched.
const CITY_PATTERNS = [
  [/\bboise\b|\bidaho\b/i, -7],        // Mountain
  [/\bhouston\b|\btexas\b|\btx\b/i, -6], // Central
  [/\bontario\b|\btoronto\b|\bpickering\b/i, -5], // Eastern (Canada)
  [/\bnew\s*york\b|\bnyc\b/i, -5],     // Eastern
  [/\bcalifornia\b|\blos\s*angeles\b/i, -8], // Pacific
  [/\bsydney\b|\bmelbourne\b|\bbrisbane\b/i, 10], // AEST
  [/\bperth\b/i, 8], // AWST
  [/\blondon\b|\buk\b/i, 0],
];

const formatClock = (hour24, minute) => {
  const h = ((hour24 % 24) + 24) % 24;
  const period = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${period}`;
};

const buildNigeriaTimeNote = (scheduleRaw = '') => {
  const text = (scheduleRaw || '').trim();
  if (!text) return null;

  let matchedOffset = null;
  const tzFound = TZ_PATTERNS.find(([p]) => p.test(text));
  if (tzFound) matchedOffset = tzFound[1];
  if (matchedOffset === null) {
    const found = CITY_PATTERNS.find(([p]) => p.test(text));
    if (found) matchedOffset = found[1];
  }
  if (matchedOffset === null) return null; // don't guess — leave description untouched

  const diff = NIGERIA_UTC_OFFSET - matchedOffset; // hours Nigeria is ahead of the client's zone
  const diffLabel = diff === 0 ? 'the same time as Nigeria (WAT)'
    : diff > 0 ? `${diff} hour${diff === 1 ? '' : 's'} ahead of Nigeria (WAT)`
    : `${Math.abs(diff)} hour${Math.abs(diff) === 1 ? '' : 's'} behind Nigeria (WAT)`;

  // Try to also convert an explicit time range, e.g. "8:00 AM - 5:00 PM"
  const timeMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*([AaPp][Mm])\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*([AaPp][Mm])/);
  if (timeMatch) {
    const to24 = (h, m, ap) => {
      let hour = Number(h) % 12;
      if (/p/i.test(ap)) hour += 12;
      return { hour, minute: Number(m || 0) };
    };
    const start = to24(timeMatch[1], timeMatch[2], timeMatch[3]);
    const end   = to24(timeMatch[4], timeMatch[5], timeMatch[6]);

    const startNigeria = formatClock(start.hour + diff, start.minute);
    const endNigeria   = formatClock(end.hour + diff, end.minute);

    return `🕒 **Nigeria Time (WAT): ${startNigeria} – ${endNigeria}** (approx. — this schedule's timezone is ${diffLabel})`;
  }

  return `🕒 **Nigeria Time (WAT) Note:** This role's working hours are set to a timezone that is ${diffLabel}.`;
};

// ── STEP 1: listing — every open job's id+title, straight from /search's
// own server-rendered HTML. Plain HTTP, no browser (see file header).
const scanListing = async () => {
  const res = await axios.get(LIST_URL, { headers: { 'User-Agent': UA }, timeout: NAV_TIMEOUT_MS });
  const re = /href="\/jobs\/(\d+)"><div[^>]*><div[^>]*><p[^>]*>([^<]*)<\/p>/g;
  const seen = new Map();
  let m;
  while ((m = re.exec(res.data))) {
    if (!seen.has(m[1])) seen.set(m[1], m[2].replace(/&amp;/g, '&').trim());
  }
  return [...seen.entries()].map(([id, title]) => ({ id, href: `/jobs/${id}`, title }));
};

// ── STEP 2: detail page — title, sidebar fields, real description HTML ───────
const fetchJobDetail = async (page, href) => {
  const url = `${BASE_URL}${href}`;
  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: NAV_TIMEOUT_MS });
    await sleep(SETTLE_MS);

    const data = await page.evaluate(() => {
      const title = document.querySelector('p.text-3xl')?.textContent?.trim() || '';
      const pairs = {};
      document.querySelectorAll('p').forEach(p => {
        if ((p.className || '').includes('text-gray-400')) {
          const next = p.nextElementSibling;
          if (next) pairs[p.textContent.trim()] = next.textContent.trim();
        }
      });
      const descEl = document.querySelector('.job-description');
      return { title, pairs, descriptionHtml: descEl ? descEl.innerHTML : '' };
    });

    if (!data.title || !data.descriptionHtml) return { pass: false, reason: 'MISSING_CORE_FIELDS' };
    return { pass: true, url, ...data };
  } catch (e) {
    return { pass: false, reason: `FETCH_ERROR:${e.message}` };
  }
};

const fetchBruntwork = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 BRUNTWORK (Tier 1 — auto-publish)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const allCards = await scanListing();
  if (allCards.length === 0) { console.log('  [BW] No jobs found this run'); return []; }
  console.log(`  [BW] ${allCards.length} listing(s) found on /search`);

  // Pre-filter by the deterministic apply_link BEFORE paying for a single
  // Puppeteer page load — see file header for why this matters at ~700 jobs.
  // Chunked: filterOutExistingJobs() builds a Postgrest `.in(...)` query
  // string from every URL at once, and ~700 URLs in one query blows past
  // Supabase's query-string length limit (confirmed live: silent "Bad
  // Request" on every one of its five lookups, which — unchunked — would
  // make this filter a no-op forever, re-scraping the whole board every run).
  const CHUNK_SIZE = 100;
  const candidates = allCards.map(c => ({ ...c, apply_link: `${BASE_URL}${c.href}/apply` }));
  const newCandidates = [];
  for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
    const chunk = candidates.slice(i, i + CHUNK_SIZE);
    newCandidates.push(...await filterOutExistingJobs(chunk, 'apply_link'));
  }
  console.log(`  [BW] ${newCandidates.length} not yet in VipRemota's records`);
  if (newCandidates.length === 0) return [];

  const toFetch = newCandidates.slice(0, HARD_MAX_NEW_PER_RUN);
  if (newCandidates.length > toFetch.length) {
    console.log(`  [BW] Capping this run to ${toFetch.length} new listing(s), remaining ${newCandidates.length - toFetch.length} roll over to the next run`);
  }

  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(UA);

    const jobs = [];
    let failed = 0;
    for (const card of toFetch) {
      const detail = await fetchJobDetail(page, card.href);
      if (!detail.pass) { failed++; await sleep(DELAY_MS); continue; }

      const scheduleRaw = detail.pairs['Work Schedule and Timezone'] || '';
      const nigeriaNote  = buildNigeriaTimeNote(scheduleRaw);
      const descriptionHtml = nigeriaNote
        ? `<p>${nigeriaNote}</p>${detail.descriptionHtml}`
        : detail.descriptionHtml;

      const publishedRaw = detail.pairs['Published on'];
      const publishedDate = publishedRaw ? new Date(publishedRaw) : null;

      jobs.push(norm({
        title:       detail.title,
        company:     'BruntWork',
        description: descriptionHtml,
        apply_link:  `${detail.url}/apply`,
        type:        detail.pairs['Job Type'] || 'Full-time',
        // Deliberately NOT passing through BruntWork's own category label
        // (e.g. "Accounting and Finance", "Healthcare") — it doesn't match
        // VipRemota's canonical category list (e.g. "Finance & Accounting"),
        // and a mismatched string would be an orphan category invisible to
        // the platform's filters. Leaving this unset lets norm() run its own
        // keyword-based detectCategory() against title+description, same as
        // every other fetcher — recategorizeAllJobs() double-checks it after
        // insert with the AI escalation path for anything ambiguous.
        location:    '', // no geo restriction — norm() defaults to 'Worldwide'
        date:        (publishedDate && !isNaN(publishedDate)) ? publishedDate.toISOString() : new Date().toISOString(),
        source_url:  detail.url,
      }, SOURCE_KEY, SOURCE_NAME, true));

      await sleep(DELAY_MS);
    }

    console.log(`  [BW] ✅ ${jobs.length} job(s) ready | ❌ ${failed} failed`);
    return jobs;
  } finally {
    await browser.close();
  }
};

module.exports = { fetchBruntwork, buildNigeriaTimeNote, scanListing, BASE_URL };
