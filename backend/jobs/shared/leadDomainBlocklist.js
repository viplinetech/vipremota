'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Dismissed-Lead Domain Blocklist
//
// The moment an admin dismisses a lead, that domain is blocked from ever
// surfacing as a lead again, immediately - no code change/deploy needed, and
// it applies across EVERY leads fetcher (jsearchIndeed.js, remoteCom.js,
// remoteIo.js, realWorkFromAnywhere.js), not just the one that happened to
// surface it. This complements each fetcher's own hardcoded BLOCKED_DOMAINS
// list (which still exists for domains an admin wants blocked pre-emptively,
// before ever seeing a lead from them) - this one is populated automatically
// from admin behavior instead of requiring a code change each time.
//
// Stored as a plain JSON array of hostnames in site_settings (same pattern
// already used for plans_json, job_categories_json, etc.) rather than a
// dedicated table - it's a simple list, not relational data, and this way
// every fetcher already has a supabase client in scope to read it with no
// new table/migration required.
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../../config/db');

const SETTING_KEY = 'blocked_lead_domains_json';

// A short in-process cache - every fetcher run calls isDomainBlocked() once
// per candidate lead (potentially hundreds of times per run), so re-querying
// site_settings on every single call would be wasteful. 5 minutes is short
// enough that a domain blocked mid-run on one fetcher still takes effect for
// the very next fetcher/run without a restart.
let cache = null;
let cacheAt = 0;
const CACHE_MS = 5 * 60 * 1000;

const normalizeHost = (raw) => String(raw || '').trim().toLowerCase().replace(/^www\./, '');

// Remote.com and RealWorkFromAnywhere are "gated" leads sources (see their
// own file headers) - for a job whose real destination can't be confirmed,
// the lead's apply_link is the PLATFORM'S OWN page, not the employer's.
// Blocking that domain would mean dismissing even one such lead silently
// blocks EVERY future lead from that entire source - a much bigger action
// than "stop showing me leads from this one bad domain", and not something
// a single dismiss click should be able to trigger by accident. Any OTHER
// domain (the real employer/agency a lead actually pointed to, or anything
// from an aggregator like JSearch/remote.io where apply_link already is the
// real destination) is still freely blockable as normal.
const NEVER_AUTO_BLOCK = new Set(['remote.com', 'realworkfromanywhere.com']);

const loadBlockedDomains = async (forceFresh = false) => {
  if (!forceFresh && cache && Date.now() - cacheAt < CACHE_MS) return cache;
  try {
    const { data, error } = await supabase.from('site_settings').select('value').eq('key', SETTING_KEY).single();
    if (error && error.code !== 'PGRST116') throw error; // PGRST116 = no row yet, not a real error
    const list = data?.value ? JSON.parse(data.value) : [];
    cache = new Set(Array.isArray(list) ? list.map(normalizeHost) : []);
  } catch (e) {
    console.error('  [LeadDomainBlocklist] ⚠️  Could not load blocklist, treating as empty this run:', e.message);
    cache = cache || new Set(); // keep whatever we had before rather than silently unblocking everything on a transient error
  }
  cacheAt = Date.now();
  return cache;
};

// Accepts either a full URL or a bare hostname - every leads fetcher already
// has a URL (apply_link) in hand at the point it needs this check.
const extractHost = (urlOrHost) => {
  try { return normalizeHost(new URL(urlOrHost).hostname); }
  catch { return normalizeHost(urlOrHost); }
};

const isDomainBlocked = async (urlOrHost) => {
  const host = extractHost(urlOrHost);
  if (!host) return false;
  const blocked = await loadBlockedDomains();
  return blocked.has(host);
};

// Called by PUT /api/admin/job-leads/:id/dismiss the instant an admin
// dismisses a lead - adds that lead's own domain immediately, so the very
// next fetcher run (any source) already excludes it. No-op if already
// blocked (idempotent, safe to call on every dismiss regardless).
const blockDomainFromUrl = async (urlOrHost, { reason, blockedBy } = {}) => {
  const host = extractHost(urlOrHost);
  if (!host) return { blocked: false, host: null };
  if (NEVER_AUTO_BLOCK.has(host)) {
    console.log(`  [LeadDomainBlocklist] Skipped blocking "${host}" - that's a whole leads source's own domain, not a specific bad one; blocking it would silently stop every future lead from that source.`);
    return { blocked: false, host, exempt: true };
  }

  const blocked = await loadBlockedDomains(true); // fresh read - don't clobber another admin's concurrent addition with a stale cached list
  if (blocked.has(host)) return { blocked: true, host, alreadyBlocked: true };

  const { data } = await supabase.from('site_settings').select('value').eq('key', SETTING_KEY).single();
  let list = [];
  try { list = data?.value ? JSON.parse(data.value) : []; } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  list.push(host);

  const { error } = await supabase.from('site_settings').upsert(
    { key: SETTING_KEY, value: JSON.stringify(list), updated_at: new Date().toISOString() },
    { onConflict: 'key' }
  );
  if (error) {
    console.error('  [LeadDomainBlocklist] ❌ Could not save blocked domain:', error.message);
    return { blocked: false, host, error: error.message };
  }

  cache = new Set(list.map(normalizeHost)); // update in-process cache immediately, don't wait for the next loadBlockedDomains()
  cacheAt = Date.now();
  console.log(`  [LeadDomainBlocklist] 🚫 Blocked domain "${host}"${blockedBy ? ` (by ${blockedBy})` : ''}${reason ? ` - ${reason}` : ''}`);
  return { blocked: true, host, alreadyBlocked: false };
};

module.exports = { isDomainBlocked, blockDomainFromUrl, loadBlockedDomains };
