'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Remote.io LEADS Fetcher (Anywhere only)
//
// Source:  https://remote.io/remote-jobs/anywhere
// Type:    Lead generation only - NOT a normal job-import fetcher. Same
//          model as fetchers/remoteCom.js: writes to job_leads for manual
//          admin review, never inserts into the jobs table directly.
//
// WHY A HEADLESS BROWSER (verified live, this is the actual site behavior):
//   remote.io is a client-side-rendered app (Vite bundle) - a plain HTTP
//   fetch of any listing page (including ?page=2, ?page=3, ...) returns a
//   static SEO fallback showing only the newest ~20 jobs, byte-for-byte
//   identical regardless of the page number in the URL (confirmed with a
//   direct diff). The REAL paginated listing (~211 jobs across 8 pages,
//   ~30 per page) only exists after the page's own JavaScript runs, which
//   is why this fetcher uses Puppeteer instead of axios+cheerio like every
//   other fetcher in this codebase - there is no plain-HTTP way to reach
//   more than the newest 20 jobs here.
//
// WHY THIS IS STILL "LEADS", NOT AUTO-IMPORT:
//   Even though the real per-job Apply link (see below) usually reaches the
//   employer's actual ATS directly, an admin still needs to look at the
//   job once before it goes live - same standard every leads source in
//   this codebase holds to, not a lower bar just because this source
//   happens to resolve better than remote.com's did.
//
// A GENUINE IMPROVEMENT OVER remote.com'S LEADS, THOUGH:
//   remote.com's Apply destination is decided entirely by client-side JS
//   at click time with no way to see it in advance - hence gated, manual-
//   screenshot-only leads, always. remote.io's job detail page renders a
//   plain <a href="..."> Apply button with the REAL destination already
//   in the HTML (verified live: a sampled job's Apply button pointed
//   straight at https://job-boards.greenhouse.io/<company>/jobs/<id> -
//   the employer's own Greenhouse board, not an in-platform form). This
//   fetcher captures that real destination as the lead's apply_link, so
//   the admin "Publish Lead" flow's existing host-based auto-extraction
//   (jobs/shared/leadExtractors.js) already picks it up automatically
//   whenever that destination happens to be a source it already supports
//   (Greenhouse, Ashby, applytojob.com, etc.) - no new registration
//   needed here, since the dispatcher matches by the REAL destination
//   host, and this is exactly that. Leads landing on an unsupported host
//   fall back to the manual screenshot importer, same as any other source.
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../../config/db');
const { filterOutExistingJobs } = require('../shared/existingJobsFilter');
const { isDomainBlocked } = require('../shared/leadDomainBlocklist');

const BASE_URL       = 'https://remote.io';
const LIST_URL       = `${BASE_URL}/remote-jobs/anywhere`;
const HARD_MAX_PAGES = 20;   // real depth is ~8 pages/~211 jobs at time of writing - generous ceiling, not a hard assumption
const CAUGHT_UP_RATIO = 0.8; // stop once ≥80% of a page's jobs are already-known leads, same threshold remoteCom.js uses
const NAV_TIMEOUT_MS  = 30000;
const SETTLE_MS       = 1200; // brief pause after navigation for client-side rendering to finish
const DELAY_MS        = 500;  // politeness delay between detail-page visits

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Every apply_link already stored as a lead from this publisher - note this
// is the REAL destination link (see file header), not a remote.io URL, so
// this doubles as "have we already surfaced this exact employer posting"
// even if a different remote.io listing pointed at the same posting.
const loadKnownUrls = async () => {
  const { data, error } = await supabase.from('job_leads').select('apply_link').eq('publisher', 'Remote.io');
  if (error) { console.error('  [RIO] ⚠️  Could not load known leads, continuing anyway:', error.message); return new Set(); }
  return new Set((data || []).map(l => l.apply_link));
};

// ── STEP 1: walk the real (JS-rendered) paginated listing ────────────────────
const scanListingPages = async (page) => {
  const cards = [];

  for (let pageNum = 1; pageNum <= HARD_MAX_PAGES; pageNum++) {
    const url = pageNum === 1 ? LIST_URL : `${LIST_URL}?page=${pageNum}`;
    try {
      await page.goto(url, { waitUntil: 'networkidle2', timeout: NAV_TIMEOUT_MS });
      await sleep(SETTLE_MS);
      await page.waitForSelector('a[data-testid^="card-job-"]', { timeout: 8000 }).catch(() => {});
    } catch (e) {
      console.error(`  [RIO] ❌ Listing page ${pageNum} navigation error:`, e.message);
      break;
    }

    const pageCards = await page.$$eval('a[data-testid^="card-job-"]', els => els.map(el => {
      const id = el.getAttribute('data-testid').replace('card-job-', '');
      const title = el.querySelector(`[data-testid="text-job-title-${id}"]`)?.textContent?.trim() || '';
      const company = el.querySelector(`[data-testid="text-company-${id}"]`)?.textContent?.trim() || '';
      return { href: el.getAttribute('href'), title, company };
    }));

    if (pageCards.length === 0) { console.log(`  [RIO] Listing page ${pageNum}: no jobs, stopping`); break; }
    cards.push(...pageCards);
    console.log(`  [RIO] Listing page ${pageNum}: ${pageCards.length} job(s)`);

    // The "Next" button is present-but-disabled on the true last page
    // (verified live) - a cleaner stop signal than guessing from card count.
    const nextDisabled = await page.$eval('[data-testid="button-next-page"]', el => el.disabled || el.getAttribute('aria-disabled') === 'true').catch(() => true);
    if (nextDisabled) { console.log(`  [RIO] Reached the last page at ${pageNum}`); break; }

    await sleep(DELAY_MS);
  }

  return cards;
};

// ── STEP 2: visit each new job's detail page for the real Apply link + copy ──
const fetchJobDetail = async (page, card) => {
  const url = `${BASE_URL}${card.href}`;
  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: NAV_TIMEOUT_MS });
    await sleep(SETTLE_MS);

    const data = await page.evaluate(() => {
      const text = sel => document.querySelector(sel)?.textContent?.trim() || '';
      const applyEl = document.querySelector('[data-testid="button-apply-desktop"]') || document.querySelector('[data-testid="button-apply-mobile"]');
      return {
        title:       text('[data-testid="text-job-title"]'),
        company:     text('[data-testid="text-company-name"]'),
        salaryText:  text('[data-testid="text-salary"]'),
        description: document.querySelector('[data-testid="text-job-description"]')?.innerHTML || '',
        applyHref:   applyEl ? applyEl.getAttribute('href') : null,
      };
    });

    if (!data.applyHref) return { pass: false, reason: 'NO_APPLY_LINK' };
    if (!data.description) return { pass: false, reason: 'NO_DESCRIPTION' };

    // A relative Apply href would mean it stayed on remote.io itself rather
    // than reaching an external ATS - treat that the same as remote.com's
    // gated case (still a valid lead, just can't auto-extract from it).
    let applyLink = data.applyHref;
    try { applyLink = new URL(data.applyHref, BASE_URL).href; } catch { /* keep as-is */ }

    return { pass: true, pageUrl: url, applyLink, ...data };
  } catch (e) {
    return { pass: false, reason: `FETCH_ERROR:${e.message}` };
  }
};

// Loose parse of a salary string like "$150,000 - $255,000 / year" or
// "$22 - $26 / hour" - best-effort only, never blocks a lead either way.
// (Not currently stored on job_leads - kept for when a future admin-facing
// preview wants it without re-fetching the page.)
const parseSalary = (text = '') => {
  const m = text.match(/\$(\d[\d,.]*)\s*(?:-|–|—)\s*\$?(\d[\d,.]*)/);
  if (!m) return { min: 0, max: 0 };
  return { min: Number(m[1].replace(/,/g, '')), max: Number(m[2].replace(/,/g, '')) };
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
// Always returns [] to the main pipeline (never inserts into jobs directly)
// - everything found goes into job_leads for manual admin review, same
// contract as remote.com's fetcher.
const fetchRemoteIo = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 REMOTE.IO LEADS (Anywhere only → admin review queue)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(UA);

    const cards = await scanListingPages(page);
    if (cards.length === 0) { console.log('  [RIO] No jobs found this run'); return []; }

    const knownPageUrls = new Set(); // remote.io page URLs already visited this run isn't the dedup key - see loadKnownUrls' note
    const leadRows = [];
    let detailFailed = 0, alreadyKnown = 0;
    const knownApplyLinks = await loadKnownUrls();

    for (const card of cards) {
      if (knownPageUrls.has(card.href)) continue; // safety against duplicate cards within the same run
      knownPageUrls.add(card.href);

      const detail = await fetchJobDetail(page, card);
      if (!detail.pass) { detailFailed++; await sleep(DELAY_MS); continue; }

      if (knownApplyLinks.has(detail.applyLink)) { alreadyKnown++; await sleep(DELAY_MS); continue; }

      // Dismissing any lead blocks its domain going forward (see
      // leadDomainBlocklist.js) - checked against the REAL destination here
      // (Greenhouse/Ashby/etc.), not remote.io itself, since that's what
      // detail.applyLink actually is for this source.
      // eslint-disable-next-line no-await-in-loop
      if (await isDomainBlocked(detail.applyLink)) { await sleep(DELAY_MS); continue; }

      leadRows.push({
        title:          (detail.title || card.title).substring(0, 300),
        company:        (detail.company || card.company).substring(0, 300),
        apply_link:     detail.applyLink,
        publisher:      'Remote.io',
        search_query:   'Anywhere',
        search_country: null,
        posted_at:      null, // only relative text ("1 hour ago") available, not an absolute date
      });
      await sleep(DELAY_MS);
    }

    console.log(`  [RIO] Checked ${cards.length} listing(s): ✅ ${leadRows.length} new | 🔁 ${alreadyKnown} already known | ❌ ${detailFailed} failed`);
    if (leadRows.length === 0) return [];

    // Never surface a lead for a job that's already live on VipRemota, no
    // matter how it got there - see shared/existingJobsFilter.js.
    const dedupedRows = await filterOutExistingJobs(leadRows);
    if (dedupedRows.length === 0) return [];

    const { error, count } = await supabase
      .from('job_leads')
      .upsert(dedupedRows, { onConflict: 'apply_link', ignoreDuplicates: true, count: 'exact' });

    if (error) console.error('  [RIO] ❌ Error saving leads:', error.message);
    else console.log(`  [RIO] ✅ ${count ?? dedupedRows.length} lead(s) added to the admin review queue`);

    return []; // never feeds the normal jobs pipeline
  } finally {
    await browser.close();
  }
};

module.exports = { fetchRemoteIo, parseSalary };
