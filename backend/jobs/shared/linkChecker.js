// ─── Job Link Health Checker ──────────────────────────────────────────────
// Verifies a job's apply link is still live and, if it's confirmed gone,
// flips the job to status:'expired' so it silently drops out of getJobs()
// (which only ever returns status:'active' jobs) - a member can never land
// on a dead/expired posting from VipRemota again.
//
// Applies to EVERY active job regardless of source, including batch-import
// listings, which otherwise have no expiry mechanism at all (deduplicator.js
// excludes 'batch_import' from its age-based expiry since that logic assumes
// a re-crawled source; a manually entered one-off listing is never re-seen).
//
// A single bad response never expires a job - ATS/company sites routinely
// 403 or block automated requests without the job actually being gone. A job
// only gets expired once we've confirmed it's actually gone (repeated
// 404/410) or it has been unreachable for a sustained run of checks.
// ─────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const supabase = require('../../config/db');

const REQUEST_TIMEOUT_MS   = 8000;
const CONCURRENCY          = 5;
const BATCH_SIZE           = 150;   // jobs checked per cron run
const CONFIRM_DEAD_STRIKES = 2;     // consecutive clear-dead results before expiring
const CONFIRM_STALE_STRIKES = 6;    // consecutive inconclusive/unreachable results before expiring

const UA = 'Mozilla/5.0 (compatible; VipRemotaLinkChecker/1.0; +https://www.vipremota.com)';

// Most ATS career sites (Ashby, Greenhouse, Lever, and similar SPAs) return
// HTTP 200 even for a gone posting - the page loads fine, then client-side
// JS renders a "job not found" state. A status-code check alone misses this
// entirely, so a 200 response is also scanned for these phrases before being
// trusted as 'ok'. Checked only against the first slice of the page (these
// messages always appear in the initial heading/title, and it keeps the
// regex cheap on large pages).
const NOT_FOUND_PATTERNS = [
  /job (was )?not found/i,
  /position (was )?not found/i,
  /posting (was )?not found/i,
  /job posting not found/i,
  /this (job|position|posting|opening) (is|has been) (no longer available|closed|filled|removed)/i,
  /no longer accepting applications/i,
  /this (job|position|listing) (doesn't|does not) exist/i,
  /job you requested was not found/i,
  /we couldn't find (this|that) job/i,
];
const BODY_SCAN_CHARS = 4000;

// Classifies one HTTP outcome. 'dead' = the posting is confirmed gone.
// 'ok' = still live. 'inconclusive' = can't tell (bot-blocked, rate limited,
// transient network/server error) - never trusted alone, only on a streak.
const classify = (status, err, bodyText) => {
  if (err) return 'inconclusive'; // timeout, DNS failure, connection refused, etc.
  if (status === 404 || status === 410) return 'dead';
  if (status >= 200 && status < 400) {
    const snippet = typeof bodyText === 'string' ? bodyText.slice(0, BODY_SCAN_CHARS) : '';
    if (NOT_FOUND_PATTERNS.some(re => re.test(snippet))) return 'dead';
    return 'ok';
  }
  return 'inconclusive'; // 401/403/429/5xx and anything else ambiguous
};

// ── Ashby-hosted jobs: verified as we discovered by direct testing that
// Ashby's SPA can client-side-render a "Job not found" page for a job that
// Ashby's OWN public board API still reports as isListed:true (a caching/
// hydration mismatch on Ashby's end, not the job actually being gone). Since
// this codebase already trusts that exact API to source these jobs
// (shared/ashby.js), it's the authoritative check here too - scraping the
// SPA's rendered text is unreliable and risks false-positive expiry of a
// genuinely open job. One board fetch is cached and reused for every job on
// that board within a single checkJobLinks() run.
const ASHBY_URL_RE = /^https?:\/\/jobs\.ashbyhq\.com\/([^/]+)\/([0-9a-f-]{36})/i;

const ashbyBoardCache = new Map(); // boardName -> Promise<jobs[] | null>

// ── BruntWork-hosted jobs: same reasoning as Ashby above, different cause.
// /jobs/{id}/apply is a client-rendered React page that renders an apply
// form without validating the id against anything - a closed job's apply
// page keeps loading fine (likely 200, no "not found" text), so the generic
// classify() check below would never catch it. The real signal is simpler
// and already built: a closed job's id just stops appearing in /search's
// own listing (see fetchers/bruntwork.js scanListing, the exact same source
// of truth the fetcher itself uses to discover jobs). One /search scrape is
// cached and reused for every BruntWork job checked within a single
// checkJobLinks() run.
const BRUNTWORK_URL_RE = /bruntworkcareers\.co\/jobs\/(\d+)\/apply/i;
let bruntworkOpenIdsPromise = null;

const getBruntworkOpenIds = () => {
  if (!bruntworkOpenIdsPromise) {
    const { scanListing } = require('../fetchers/bruntwork');
    bruntworkOpenIdsPromise = scanListing()
      .then(cards => new Set(cards.map(c => c.id)))
      .catch(() => null); // null = couldn't reach /search this run
  }
  return bruntworkOpenIdsPromise;
};

const checkBruntworkJob = async (jobId) => {
  const openIds = await getBruntworkOpenIds();
  if (openIds === null) return 'inconclusive'; // couldn't reach /search this run
  return openIds.has(jobId) ? 'ok' : 'dead';
};

const getAshbyBoard = (boardName) => {
  if (!ashbyBoardCache.has(boardName)) {
    const apiUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardName)}?includeCompensation=true`;
    ashbyBoardCache.set(boardName, axios.get(apiUrl, {
      timeout: REQUEST_TIMEOUT_MS,
      headers: { 'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)', 'Accept': 'application/json' },
    }).then(res => res.data?.jobs || []).catch(() => null)); // null = API call itself failed
  }
  return ashbyBoardCache.get(boardName);
};

const checkAshbyJob = async (boardNameEncoded, jobId) => {
  const boardName = decodeURIComponent(boardNameEncoded);
  const boardJobs = await getAshbyBoard(boardName);
  if (boardJobs === null) return 'inconclusive'; // couldn't reach Ashby's API this run
  const match = boardJobs.find(j => (j.jobUrl || '').includes(jobId));
  if (!match) return 'dead';       // no longer present on the board at all
  if (match.isListed === false) return 'dead'; // present but explicitly unlisted/closed
  return 'ok';
};

const checkOne = async (job) => {
  const url = job.apply_link || job.source_url;
  if (!url) return { id: job.id, result: 'ok' }; // nothing to check, leave alone

  const ashbyMatch = url.match(ASHBY_URL_RE);
  if (ashbyMatch) {
    return { id: job.id, result: await checkAshbyJob(ashbyMatch[1], ashbyMatch[2]) };
  }

  const bruntworkMatch = url.match(BRUNTWORK_URL_RE);
  if (bruntworkMatch) {
    return { id: job.id, result: await checkBruntworkJob(bruntworkMatch[1]) };
  }

  try {
    const res = await axios.get(url, {
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 5,
      validateStatus: () => true,
      headers: { 'User-Agent': UA },
      responseType: 'text',
      transformResponse: (data) => data, // keep raw string, don't let axios try to JSON.parse HTML
    });
    return { id: job.id, result: classify(res.status, null, res.data) };
  } catch (e) {
    return { id: job.id, result: classify(null, e) };
  }
};

// Simple fixed-concurrency pool - no new dependency needed for this batch size.
const runPool = async (items, worker, concurrency) => {
  const results = [];
  let i = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
};

const checkJobLinks = async () => {
  ashbyBoardCache.clear(); // fresh board data every run, never reuse a stale cache across runs
  bruntworkOpenIdsPromise = null; // fresh /search scrape every run, same reasoning

  const { data: jobs, error } = await supabase
    .from('jobs')
    .select('id, apply_link, source_url, link_check_fail_count, link_check_last_result')
    .eq('status', 'active')
    .order('link_check_last_at', { ascending: true, nullsFirst: true })
    .limit(BATCH_SIZE);

  if (error) { console.error('⚠️  Link checker: could not load jobs:', error.message); return { checked: 0, expired: 0 }; }
  if (!jobs?.length) { console.log('🔗 Link checker: no active jobs to check'); return { checked: 0, expired: 0 }; }

  const results = await runPool(jobs, checkOne, CONCURRENCY);
  const now = new Date().toISOString();

  let expiredCount = 0;
  for (const job of jobs) {
    const outcome = results.find(r => r.id === job.id)?.result || 'inconclusive';

    if (outcome === 'ok') {
      await supabase.from('jobs').update({
        link_check_fail_count: 0,
        link_check_last_result: 'ok',
        link_check_last_at: now,
      }).eq('id', job.id);
      continue;
    }

    const priorCount = job.link_check_fail_count || 0;
    // A dead-vs-inconclusive result on this check resets the OTHER streak -
    // only consecutive same-type strikes count toward expiry.
    const sameStreak = job.link_check_last_result === outcome;
    const newCount = sameStreak ? priorCount + 1 : 1;
    const threshold = outcome === 'dead' ? CONFIRM_DEAD_STRIKES : CONFIRM_STALE_STRIKES;

    if (newCount >= threshold) {
      await supabase.from('jobs').update({
        status: 'expired',
        link_check_fail_count: newCount,
        link_check_last_result: outcome,
        link_check_last_at: now,
      }).eq('id', job.id);
      expiredCount++;
    } else {
      await supabase.from('jobs').update({
        link_check_fail_count: newCount,
        link_check_last_result: outcome,
        link_check_last_at: now,
      }).eq('id', job.id);
    }
  }

  console.log(`🔗 Link checker: checked ${jobs.length} jobs, expired ${expiredCount}`);
  return { checked: jobs.length, expired: expiredCount };
};

module.exports = { checkJobLinks };
