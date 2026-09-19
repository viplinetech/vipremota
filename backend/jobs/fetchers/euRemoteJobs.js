'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — EU Remote Jobs LEADS Fetcher (Worldwide-tagged only)
//
// Source:  https://euremotejobs.com/ - "Location: Worldwide" filter
// Type:    Lead generation only - writes to job_leads for manual admin
//          review, never inserts into jobs directly. Same model as
//          remoteCom.js/remoteIo.js.
//
// WHY LEADS-ONLY, NOT AUTO-PUBLISH:
//   This site is itself an aggregator - some listings are original posts,
//   others are re-posts of jobs already sourced elsewhere (e.g. its
//   20four7VA listings duplicate what backend/jobs/fetchers/breezy.js
//   already pulls directly - filterOutExistingJobs handles that dedup).
//   Apply link quality varies by listing (some go straight to the
//   employer's own ATS, others may route through less reliable pages), so
//   an admin reviews each one before it goes live, same bar every leads
//   source here holds to.
//
// WHY A HEADLESS BROWSER IS NEEDED (verified live):
//   The site's own "Location: Worldwide" filter checkbox does NOT reliably
//   mean worldwide-eligible - live-checked 40 listings and found jobs
//   tagged worldwide that were actually UK/Spain-only, and jobs whose real
//   Location text says "Worldwide" that weren't tagged at all. So this
//   fetcher does NOT trust that filter/tag - it's only used to narrow the
//   candidate pool, and every candidate's own Location TEXT (the same
//   trust signal Greenhouse/Ashby's WORLDWIDE_LOCATIONS check uses) is
//   independently verified against its own job page before it's kept.
//
//   The filter itself requires a fresh WordPress nonce (var ERJ = {nonce:
//   '...'}) that's only embedded on the homepage - every other page lacks
//   it. The homepage returns an outright 403 to a plain HTTP request or a
//   default headless Chrome (its bot-protection WAF), but loads fine once
//   navigator.webdriver is hidden and --disable-blink-features=
//   AutomationControlled is set - confirmed live, this is the minimum
//   needed, no proxy/CAPTCHA-solving required. Once the nonce is pulled,
//   the actual paginated search itself is a plain POST to admin-ajax.php
//   (action=erj_ajax_search) - fast, no browser needed for that part - and
//   each job's own detail page (title/location/description/apply link)
//   loads fine via plain HTTP too, oddly unprotected compared to the
//   homepage.
// ─────────────────────────────────────────────────────────────────────────────

const axios    = require('axios');
const cheerio  = require('cheerio');
const supabase = require('../../config/db');
const { filterOutExistingJobs } = require('../shared/existingJobsFilter');
const { isDomainBlocked } = require('../shared/leadDomainBlocklist');

const BASE_URL       = 'https://euremotejobs.com';
const AJAX_URL       = `${BASE_URL}/wp-admin/admin-ajax.php`;
const HARD_MAX_PAGES = 15; // real depth varies; generous ceiling, not a hard assumption
const NAV_TIMEOUT_MS = 30000;
const DELAY_MS        = 400; // politeness delay between detail-page visits

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── STEP 1: get a fresh nonce from the homepage (needs the stealth flags) ────
const fetchNonce = async () => {
  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'] });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
    await page.setUserAgent(UA);
    await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
    await sleep(1500);
    const html = await page.content();
    const m = html.match(/var\s+ERJ\s*=\s*\{[^}]*nonce:\s*'([a-f0-9]+)'/);
    return m ? m[1] : null;
  } finally {
    await browser.close();
  }
};

// ── STEP 2: walk the paginated search results (plain HTTP, no browser) ───────
const scanSearchPages = async (nonce) => {
  const cards = [];
  for (let pageNum = 1; pageNum <= HARD_MAX_PAGES; pageNum++) {
    let res;
    try {
      res = await axios.post(AJAX_URL, new URLSearchParams({
        action: 'erj_ajax_search',
        nonce,
        'search_region[]': 'remote-jobs-worldwide',
        page: String(pageNum),
      }), { headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: NAV_TIMEOUT_MS });
    } catch (e) {
      console.error(`  [EURJ] ❌ Search page ${pageNum} request failed:`, e.message);
      break;
    }

    const html = res.data?.data?.html || '';
    if (!res.data?.success || !html.trim()) { console.log(`  [EURJ] Search page ${pageNum}: no results, stopping`); break; }

    const $ = cheerio.load(html);
    const pageCards = $('a.job-card-link').map((_, el) => ({
      href:    $(el).attr('href'),
      title:   $(el).find('.job-title').first().text().trim(),
      company: $(el).find('.company-name').first().text().trim(),
    })).get();

    if (pageCards.length === 0) { console.log(`  [EURJ] Search page ${pageNum}: no cards, stopping`); break; }
    cards.push(...pageCards);
    console.log(`  [EURJ] Search page ${pageNum}: ${pageCards.length} candidate(s)`);

    await sleep(DELAY_MS);
  }
  return cards;
};

// Same trust bar as Greenhouse/Ashby's WORLDWIDE_LOCATIONS check - only a
// location TEXT that explicitly says "worldwide" counts, regardless of
// what the site's own filter/tag claims (proven unreliable, see file header).
const isWorldwideLocationText = (loc = '') => loc.toLowerCase().includes('worldwide');

// ── STEP 3: visit each candidate's own page for the real, independently-
// verified location text, description, and apply link ───────────────────────
const fetchJobDetail = async (card) => {
  try {
    const res = await axios.get(card.href, { headers: { 'User-Agent': UA }, timeout: NAV_TIMEOUT_MS });
    const $ = cheerio.load(res.data);

    const locationText = $('.job-listing-meta .location, li.location').first().text().trim();
    if (!isWorldwideLocationText(locationText)) return { pass: false, reason: `NOT_WORLDWIDE:${locationText}` };

    const applyLink = $('a.application_button_link').first().attr('href');
    if (!applyLink) return { pass: false, reason: 'NO_APPLY_LINK' };

    const description = $('.job_listing-description').first().html() || '';
    if (!description) return { pass: false, reason: 'NO_DESCRIPTION' };

    const company = $('.job-company a').first().text().trim() || card.company;
    const title    = $('h1.page-title').first().text().trim() || card.title;

    return { pass: true, title, company, locationText, applyLink, description, pageUrl: card.href };
  } catch (e) {
    return { pass: false, reason: `FETCH_ERROR:${e.message}` };
  }
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
// Always returns [] to the main pipeline (never inserts into jobs directly) -
// everything found goes into job_leads for manual admin review.
const fetchEuRemoteJobs = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 EU REMOTE JOBS LEADS (Worldwide-verified → admin review queue)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const nonce = await fetchNonce();
  if (!nonce) { console.error('  [EURJ] ❌ Could not obtain a search nonce - site may have changed, skipping this run'); return []; }

  const cards = await scanSearchPages(nonce);
  if (cards.length === 0) { console.log('  [EURJ] No candidates found this run'); return []; }

  const { data: known, error: knownErr } = await supabase.from('job_leads').select('apply_link').eq('publisher', 'EU Remote Jobs');
  if (knownErr) console.error('  [EURJ] ⚠️  Could not load known leads, continuing anyway:', knownErr.message);
  const knownApplyLinks = new Set((known || []).map(l => l.apply_link));

  const leadRows = [];
  let notWorldwide = 0, detailFailed = 0, alreadyKnown = 0;

  for (const card of cards) {
    const detail = await fetchJobDetail(card);
    if (!detail.pass) {
      if ((detail.reason || '').startsWith('NOT_WORLDWIDE')) notWorldwide++; else detailFailed++;
      await sleep(DELAY_MS);
      continue;
    }

    if (knownApplyLinks.has(detail.applyLink)) { alreadyKnown++; await sleep(DELAY_MS); continue; }

    // eslint-disable-next-line no-await-in-loop
    if (await isDomainBlocked(detail.applyLink)) { await sleep(DELAY_MS); continue; }

    leadRows.push({
      title:          detail.title.substring(0, 300),
      company:        detail.company.substring(0, 300),
      apply_link:     detail.applyLink,
      publisher:      'EU Remote Jobs',
      search_query:   'Worldwide',
      search_country: null,
      posted_at:      null,
    });
    await sleep(DELAY_MS);
  }

  console.log(`  [EURJ] Checked ${cards.length} candidate(s): ✅ ${leadRows.length} new | 🚫 ${notWorldwide} not genuinely worldwide | 🔁 ${alreadyKnown} already known | ❌ ${detailFailed} failed`);
  if (leadRows.length === 0) return [];

  // Never surface a lead for a job that's already live on VipRemota (e.g.
  // a 20four7VA re-post already covered by breezy.js), no matter how it
  // got there.
  const dedupedRows = await filterOutExistingJobs(leadRows);
  if (dedupedRows.length === 0) return [];

  const { error, count } = await supabase
    .from('job_leads')
    .upsert(dedupedRows, { onConflict: 'apply_link', ignoreDuplicates: true, count: 'exact' });

  if (error) console.error('  [EURJ] ❌ Error saving leads:', error.message);
  else console.log(`  [EURJ] ✅ ${count ?? dedupedRows.length} lead(s) added to the admin review queue`);

  return [];
};

module.exports = { fetchEuRemoteJobs };
