// ─── Source Access Policy Engine ──────────────────────────────────────────
// Enforces "free-access job sources only": a job source may only feed jobs
// into VipRemota's automatic import pipeline while its recorded
// access_status is one of the approved statuses below. Every other status
// (including 'unknown' - the default for anything not yet reviewed) blocks
// that source from importing, with no exception, until an admin explicitly
// approves it in source_policies.
//
// This is the single enforcement point - insertJobs() in deduplicator.js
// calls filterByPolicy() before any job reaches the jobs table, so a source
// getting disabled here takes effect immediately regardless of which
// fetcher produced the job.
// ─────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const supabase = require('../../config/db');

const APPROVED_STATUSES = [
  'free_full_access',
  'free_with_optional_account',
  'free_with_optional_premium',
  'manually_approved',
];

// Phrases that indicate a job-seeker-facing paywall/gate. Same style as the
// dead-link checker's NOT_FOUND_PATTERNS in linkChecker.js.
const GATING_PATTERNS = [
  /subscribe to view/i,
  /unlock full access/i,
  /upgrade to apply/i,
  /join to see details/i,
  /premium members? only/i,
  /start your free trial/i,
  /pay to view/i,
  /membership required/i,
  /sign ?up to unlock/i,
  /log ?in to (view|apply|continue)/i,
  /create (a |an )?account to (view|apply|continue)/i,
];
const BODY_SCAN_CHARS = 6000;

let policyCache = null;
let policyCacheAt = 0;
const CACHE_TTL_MS = 60 * 1000; // short TTL - a policy change should take effect within a minute, not require a restart

const loadPolicies = async () => {
  if (policyCache && Date.now() - policyCacheAt < CACHE_TTL_MS) return policyCache;
  const { data, error } = await supabase.from('source_policies').select('*');
  if (error) {
    console.error('⚠️  sourcePolicy: could not load source_policies, blocking all sources as a fail-safe:', error.message);
    policyCache = {}; // empty map -> every source falls through to "unknown" -> blocked
  } else {
    policyCache = Object.fromEntries((data || []).map(p => [p.source_key, p]));
  }
  policyCacheAt = Date.now();
  return policyCache;
};

const invalidateCache = () => { policyCache = null; };

// Returns the policy row for a source, or a synthetic 'unknown' row if it
// has never been registered - an unregistered source is exactly as blocked
// as one explicitly marked unknown, per spec ("disable until verified").
const getPolicy = async (sourceKey) => {
  const policies = await loadPolicies();
  return policies[sourceKey] || { source_key: sourceKey, access_status: 'unknown', source_name: sourceKey };
};

const isApproved = (accessStatus) => APPROVED_STATUSES.includes(accessStatus);

// Splits a batch of normalized job objects (each with a `.source` field)
// into { allowed, rejected } based on current source policy. Call this
// immediately before any insert - see deduplicator.js insertJobs().
const filterByPolicy = async (jobs) => {
  const policies = await loadPolicies();
  const allowed = [];
  const rejected = [];
  const countsBySource = {}; // sourceKey -> { imported, rejected }

  for (const job of jobs) {
    const key = job.source;
    const policy = policies[key];
    const status = policy?.access_status || 'unknown';
    countsBySource[key] = countsBySource[key] || { imported: 0, rejected: 0 };

    if (isApproved(status)) {
      allowed.push(job);
      countsBySource[key].imported++;
    } else {
      rejected.push({ ...job, _rejectionReason: `source access_status is '${status}'` });
      countsBySource[key].rejected++;
    }
  }

  // Persist counters + last_checked_at per source touched this run.
  await Promise.all(Object.entries(countsBySource).map(async ([key, counts]) => {
    if (!policies[key]) {
      // Never-seen source - log it so an admin notices a new fetcher exists
      // that hasn't been through source-access review yet.
      console.warn(`⚠️  sourcePolicy: source '${key}' has no policy row - treating as 'unknown' (blocked). Add it to source_policies.`);
      return;
    }
    await supabase.from('source_policies').update({
      imported_count: (policies[key].imported_count || 0) + counts.imported,
      rejected_count: (policies[key].rejected_count || 0) + counts.rejected,
      last_checked_at: new Date().toISOString(),
    }).eq('source_key', key);
  }));
  invalidateCache();

  if (rejected.length) {
    console.warn(`🚫 sourcePolicy: rejected ${rejected.length} job(s) from non-approved sources: ${[...new Set(rejected.map(j => j.source))].join(', ')}`);
  }

  return { allowed, rejected };
};

// Records a policy field change with an audit-log entry. `changedBy` is an
// admin email/id, or 'system' for an automatic health-check demotion.
const updatePolicyField = async (sourceKey, field, newValue, changedBy = 'system') => {
  const { data: current } = await supabase.from('source_policies').select(field).eq('source_key', sourceKey).single();
  const oldValue = current?.[field];
  if (oldValue === newValue) return; // no real change, no audit noise

  const { error } = await supabase.from('source_policies').update({ [field]: newValue, updated_at: new Date().toISOString() }).eq('source_key', sourceKey);
  if (error) { console.error(`⚠️  sourcePolicy: failed updating ${sourceKey}.${field}:`, error.message); return; }

  await supabase.from('source_policy_audit_log').insert({
    source_key: sourceKey, changed_field: field,
    old_value: oldValue == null ? null : String(oldValue),
    new_value: newValue == null ? null : String(newValue),
    changed_by: changedBy,
  });
  invalidateCache();
};

// Scans a live sample URL from a source for gating language and updates
// last_checked_at + evidence. If gating language is found on a currently-
// approved source, demotes it to 'application_locked' immediately and logs
// an admin-visible alert - per spec: "immediately stop importing... send an
// administrator alert... do not delete historical records."
const runHealthCheck = async (sourceKey, sampleUrl) => {
  if (!sampleUrl) return { sourceKey, outcome: 'skipped', reason: 'no sample URL available' };

  let res;
  try {
    res = await axios.get(sampleUrl, {
      timeout: 10000, maxRedirects: 5, validateStatus: () => true,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VipRemotaSourceHealthCheck/1.0; +https://www.vipremota.com)' },
      responseType: 'text', transformResponse: d => d,
    });
  } catch (e) {
    return { sourceKey, outcome: 'unreachable', reason: e.message };
  }

  const snippet = typeof res.data === 'string' ? res.data.slice(0, BODY_SCAN_CHARS) : '';
  const gatingHit = GATING_PATTERNS.find(re => re.test(snippet));

  const policy = await getPolicy(sourceKey);
  if (gatingHit && isApproved(policy.access_status)) {
    await updatePolicyField(sourceKey, 'access_status', 'application_locked', 'system');
    await supabase.from('source_policies').update({
      evidence_url: sampleUrl, evidence_text: `Automatic health check found gating phrase "${gatingHit}" on ${new Date().toISOString()}`,
      last_checked_at: new Date().toISOString(),
    }).eq('source_key', sourceKey);
    console.error(`🚨 SOURCE POLICY ALERT: '${sourceKey}' now shows gating language ("${gatingHit}") and has been disabled (application_locked). Admin review required.`);
    return { sourceKey, outcome: 'newly_gated', pattern: String(gatingHit) };
  }

  await supabase.from('source_policies').update({ last_checked_at: new Date().toISOString() }).eq('source_key', sourceKey);
  return { sourceKey, outcome: gatingHit ? 'still_gated' : 'clean' };
};

// Runs a health check against every currently-approved source, using the
// most recently inserted active job from that source as the live sample URL
// (falls back to the policy's stored evidence_url if none exist). Called
// once per fetch cycle from jobs/index.js, and manually via the admin route.
const runAllHealthChecks = async () => {
  const policies = await loadPolicies();
  const approvedKeys = Object.values(policies).filter(p => isApproved(p.access_status)).map(p => p.source_key);
  if (!approvedKeys.length) return [];

  const results = [];
  for (const key of approvedKeys) {
    const { data: sample } = await supabase
      .from('jobs')
      .select('apply_link, source_url')
      .eq('source', key)
      .eq('status', 'active')
      .order('posted_date', { ascending: false })
      .limit(1)
      .maybeSingle();

    const sampleUrl = sample?.apply_link || sample?.source_url || policies[key]?.evidence_url;
    results.push(await runHealthCheck(key, sampleUrl));
  }
  return results;
};

module.exports = { APPROVED_STATUSES, isApproved, getPolicy, filterByPolicy, updatePolicyField, runHealthCheck, runAllHealthChecks, invalidateCache };
