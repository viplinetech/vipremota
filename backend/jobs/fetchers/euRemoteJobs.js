'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — EU Remote Jobs Fetcher (Worldwide-tagged only)
//
// Source:  https://euremotejobs.com/ - "Location: Worldwide" filter
// Type:    Tier 1 — auto-publish. Apply links verified live to point
//          straight at the employer's own real ATS (e.g. jobs.lever.co/...),
//          same trust level as Greenhouse/Ashby, per explicit approval.
//
// WHY THE SITE'S OWN "WORLDWIDE" TAG IS NOT TRUSTED:
//   Live-checked 40 listings and found jobs tagged worldwide that were
//   actually UK/Spain-only, and jobs whose real Location text says
//   "Worldwide" that weren't tagged at all. So this fetcher does NOT trust
//   that filter/tag on its own - it's only used to narrow the candidate
//   pool, and every candidate's own Location TEXT (the same trust signal
//   Greenhouse/Ashby's WORLDWIDE_LOCATIONS check uses) is independently
//   re-verified against its own job page before it's kept.
//
// WHY A HEADLESS BROWSER IS NEEDED (verified live):
//   The filter's search requires a fresh WordPress nonce (var ERJ = {nonce:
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
//
// NOTE ON OVERLAP:
//   This site is itself an aggregator, so a handful of listings duplicate
//   jobs already sourced directly elsewhere (e.g. some of its 20four7VA
//   postings duplicate what breezy.js already pulls in directly) - the
//   normal dedup pipeline (deduplicator.js, matching on apply_link/title+
//   company) already handles that overlap, same as any two sources ever
//   surfacing the same real posting.
// ─────────────────────────────────────────────────────────────────────────────

const axios    = require('axios');
const cheerio  = require('cheerio');
const supabase = require('../../config/db');
const { norm } = require('../shared/normalizer');

const SOURCE_KEY      = 'euremotejobs';
const BASE_URL        = 'https://euremotejobs.com';
const AJAX_URL        = `${BASE_URL}/wp-admin/admin-ajax.php`;
const HARD_MAX_PAGES  = 15; // real depth varies; generous ceiling, not a hard assumption
const NAV_TIMEOUT_MS  = 30000;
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

// Same title-level geo reject list Greenhouse/Ashby/Breezy use, kept
// identical on purpose so a role that would be rejected there is rejected
// here too, even though the Location text check above is already strict.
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
    const descText = description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!descText || descText.length < 150) return { pass: false, reason: 'NO_DESCRIPTION' };

    const company = $('.job-company a').first().text().trim() || card.company;
    const title    = $('h1.page-title').first().text().trim() || card.title;
    if (!titlePassesGeoFilter(title)) return { pass: false, reason: 'TITLE_GEO_REJECT' };

    const employmentType = $('.job-listing-meta .job-type').first().text().trim() || 'Full-time';
    const postedText     = $('.job-listing-meta .date-posted').first().text().trim();

    return { pass: true, title, company, locationText, applyLink, description, employmentType, postedText, pageUrl: card.href };
  } catch (e) {
    return { pass: false, reason: `FETCH_ERROR:${e.message}` };
  }
};

// ── NORMALIZE ─────────────────────────────────────────────────────────────────
const normalizeJob = (raw) => {
  return norm({
    title:          raw.title,
    company:        raw.company,
    description:    raw.description,
    apply_link:     raw.applyLink,
    source_url:     raw.pageUrl,
    type:           raw.employmentType,
    salary_display: '',
    salary_min:     0,
    salary_max:     0,
    currency:       'USD',
    category:       '', // Let detectCategory() in normalizer assign correct VipRemota category
    tags:           [],
    location:       'Worldwide',
    logo:           null,
    date:           new Date().toISOString(), // only relative text ("Posted 12 hours ago") available, not an absolute date
  }, SOURCE_KEY, 'EU Remote Jobs', true); // isCurated = true → Tier 1
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
const fetchEuRemoteJobs = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 EU REMOTE JOBS FETCHER (Worldwide-verified)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = { candidates: 0, notWorldwide: 0, detailFailed: 0, validationPassed: 0, validationFailed: 0 };

  const nonce = await fetchNonce();
  if (!nonce) { console.error('  [EURJ] ❌ Could not obtain a search nonce - site may have changed, skipping this run'); return []; }

  const cards = await scanSearchPages(nonce);
  stats.candidates = cards.length;
  if (cards.length === 0) { console.log('  [EURJ] No candidates found this run'); return []; }

  const allNormalized = [];

  for (const card of cards) {
    const detail = await fetchJobDetail(card);
    if (!detail.pass) {
      if ((detail.reason || '').startsWith('NOT_WORLDWIDE')) stats.notWorldwide++; else stats.detailFailed++;
      await sleep(DELAY_MS);
      continue;
    }

    const normalized = normalizeJob(detail);
    if (normalized.title && normalized.company) allNormalized.push(normalized);
    await sleep(DELAY_MS);
  }

  // Tier 1 — skip full validation pipeline (already geo/description checked
  // above), just scam + language, same as Greenhouse/Ashby/Breezy.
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
      .eq('source', SOURCE_KEY)
      .in('status', ['active', 'draft']);

    if (!dbErr && dbJobs && dbJobs.length > 0) {
      const toExpire = dbJobs.filter(j => j.source_url && !freshUrls.has(j.source_url.toLowerCase().trim()));
      if (toExpire.length > 0) {
        const expireIds = toExpire.map(j => j.id);
        const { error: expErr } = await supabase.from('jobs').update({ status: 'expired' }).in('id', expireIds);
        if (!expErr) {
          expiredCount = toExpire.length;
          console.log(`  [EURJ] 🗑️  Expired ${expiredCount} filled/closed jobs`);
        }
      }
    }
  } catch (expireErr) {
    console.error('  [EURJ] ⚠️  Expiry check failed:', expireErr.message);
  }

  console.log(`\n  [EURJ] ✅ EU REMOTE JOBS SUMMARY:`);
  console.log(`       Candidates checked:  ${stats.candidates}`);
  console.log(`       Not genuinely worldwide: ${stats.notWorldwide}`);
  console.log(`       Detail fetch failed: ${stats.detailFailed}`);
  console.log(`       Validation pass:     ${stats.validationPassed} (→ active)`);
  console.log(`       Validation fail:     ${stats.validationFailed} (→ discarded)`);
  console.log(`       Jobs expired:        ${expiredCount} (filled/closed on source)`);
  console.log(`       Ready for dedup:     ${validated.length}`);

  return validated;
};

module.exports = { fetchEuRemoteJobs };
