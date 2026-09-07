'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Shared "already live" filter for leads fetchers
//
// Used by every leads-fetcher (jsearchIndeed.js, remoteCom.js,
// realWorkFromAnywhere.js) right before a candidate is written to
// job_leads. Strips out anything that's already a real listing in the
// `jobs` table, however it got there - auto-imported, published earlier
// from a lead, or added manually via the screenshot batch importer - so a
// cron re-scan never resurfaces a job an admin would just have to dismiss
// again.
//
// NOTE: this is a *different* safety net from the job_leads.apply_link
// unique constraint (which stops the same URL from creating a second lead
// row once one already exists, dismissed/imported/pending alike). This one
// stops a lead from being created in the first place when the underlying
// job is already live (or was ever live and later removed), even the very
// first time that URL is seen as a lead - e.g. an admin published it from a
// different lead source, added it by hand, or it was hard-deleted by the
// automatic no-interest cleanup / the admin purge-expired-jobs action.
//
// THREE SOURCES ARE CHECKED, TOGETHER COVERING EVERY CASE:
//   1. `jobs` - anything currently in the table, any status (active,
//      expired, archived, draft, needs_review - no status filter at all).
//   2. `purged_job_history` - a permanent, append-only record written just
//      before every hard delete from `jobs` (see deduplicator.js
//      recordPurgedJobs). A job's row leaving `jobs` does NOT erase its
//      history here, so a purge can never cause it to look brand-new again.
//   3. `lead_review_history` - a permanent, append-only record written the
//      moment an admin dismisses, marks-imported, or publishes a lead (see
//      leadReviewHistory.js recordLeadReviewed). A lead's job_leads row
//      being deleted (via "Clear Dismissed/Imported History") does NOT
//      erase this - clearing the queue is for UI tidiness only, it never
//      un-reviews a job.
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../../config/db');

// candidates: array of objects each containing a URL under `urlKey`.
// Returns the subset whose URL does NOT already match a `jobs` row (any
// status), a `purged_job_history` record (a job that WAS live and was
// deliberately removed), or a `lead_review_history` record (a lead already
// reviewed, whether or not its job_leads row still exists).
const filterOutExistingJobs = async (candidates, urlKey = 'apply_link') => {
  const urls = [...new Set(candidates.map(c => c[urlKey]).filter(Boolean))];
  if (!urls.length) return candidates;

  const [bySourceUrl, byApplyLink, purgedBySourceUrl, purgedByApplyLink, reviewedByApplyLink] = await Promise.all([
    supabase.from('jobs').select('source_url').in('source_url', urls),
    supabase.from('jobs').select('apply_link').in('apply_link', urls),
    supabase.from('purged_job_history').select('source_url').in('source_url', urls),
    supabase.from('purged_job_history').select('apply_link').in('apply_link', urls),
    supabase.from('lead_review_history').select('apply_link').in('apply_link', urls),
  ]);

  for (const [label, res] of [
    ['jobs.source_url', bySourceUrl], ['jobs.apply_link', byApplyLink],
    ['purged_job_history.source_url', purgedBySourceUrl], ['purged_job_history.apply_link', purgedByApplyLink],
    ['lead_review_history.apply_link', reviewedByApplyLink],
  ]) {
    if (res.error) console.error(`  [dedupe] ⚠️  Could not check ${label}, skipping this safety check:`, res.error.message);
  }

  const existing = new Set([
    ...((bySourceUrl.data || []).map(j => j.source_url)),
    ...((byApplyLink.data || []).map(j => j.apply_link)),
    ...((purgedBySourceUrl.data || []).map(j => j.source_url)),
    ...((purgedByApplyLink.data || []).map(j => j.apply_link)),
    ...((reviewedByApplyLink.data || []).map(j => j.apply_link)),
  ]);
  if (!existing.size) return candidates;

  const filtered = candidates.filter(c => !existing.has(c[urlKey]));
  const skipped = candidates.length - filtered.length;
  if (skipped) console.log(`  [dedupe] 🔁 Skipped ${skipped} lead(s) already live (or previously live and removed) in VipRemota's records`);
  return filtered;
};

module.exports = { filterOutExistingJobs };
