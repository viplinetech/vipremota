'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Shared Deduplicator
//
// THREE LAYERS of dedup protection:
//
//   Layer 1 — In-memory set (within a single fetch run)
//             Uses source_url as key (most reliable — unique per job listing)
//             Falls back to title|company if source_url is missing
//
//   Layer 2 — DB check (against existing jobs table)
//             Pulls all active/draft/needs_review source_urls at run start
//             Checks every incoming job before insert
//
//   Layer 3 — source_url unique constraint (database-level)
//             Even if layers 1+2 fail, DB rejects exact URL duplicates
//             via the jobs_source_url_unique constraint
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../../config/db');
const { filterByPolicy } = require('./sourcePolicy');

// Build the dedup key from a job object
// Prefer source_url — it's the most reliable unique identifier per job listing
// Fall back to title|company for sources that don't provide a source_url
const dedupKey = (job) => {
  if (job.source_url && job.source_url.trim()) {
    return job.source_url.trim().toLowerCase();
  }
  return `${(job.title || '').toLowerCase().trim()}|${(job.company || '').toLowerCase().trim()}`;
};

// Pull all existing jobs from DB and return a Set of dedup keys
// Called once at the start of each fetch run
const loadExistingJobs = async () => {
  // Only check active/draft/needs_review — NOT expired
  // If a job was expired but is still live on the source, it should be re-inserted
  // Greenhouse handles its own expiry via source-comparison, not age
  const { data, error } = await supabase
    .from('jobs')
    .select('title, company, source_url')
    .in('status', ['active', 'draft', 'needs_review']);

  if (error) {
    console.error('⚠️  Deduplicator: failed to load existing jobs from DB:', error.message);
    return new Set();
  }

  const existing = new Set();
  (data || []).forEach(j => {
    // Add both source_url key and title|company key for maximum coverage
    if (j.source_url && j.source_url.trim()) {
      existing.add(j.source_url.trim().toLowerCase());
    }
    existing.add(
      `${(j.title || '').toLowerCase().trim()}|${(j.company || '').toLowerCase().trim()}`
    );
  });

  console.log(`🗄️  Deduplicator: loaded ${data?.length || 0} existing jobs from DB`);
  return existing;
};

// Filter an array of incoming jobs against:
//   - existingSet (DB snapshot loaded at run start)
//   - inMemorySet (built during this call — catches within-batch duplicates)
//
// Returns: { unique: Job[], dupCount: number }
const filterDuplicates = (jobs, existingSet, inMemorySet = new Set()) => {
  const unique = [];
  let dupCount = 0;

  for (const job of jobs) {
    const key         = dedupKey(job);
    const fallbackKey = `${(job.title || '').toLowerCase().trim()}|${(job.company || '').toLowerCase().trim()}`;

    // Layer 1 — in-memory check (within this run)
    if (inMemorySet.has(key) || inMemorySet.has(fallbackKey)) {
      dupCount++;
      continue;
    }

    // Layer 2 — DB snapshot check
    if (existingSet.has(key) || existingSet.has(fallbackKey)) {
      dupCount++;
      continue;
    }

    // Passed both checks — register in both sets and accept
    inMemorySet.add(key);
    inMemorySet.add(fallbackKey);
    existingSet.add(key);
    existingSet.add(fallbackKey);
    unique.push(job);
  }

  return { unique, dupCount };
};

// Insert jobs in batches of 50
// Layer 3 (source_url unique constraint) catches any remaining URL-level dups
// Returns: { inserted: number, errors: number }
const insertJobs = async (rawJobs) => {
  if (!rawJobs || rawJobs.length === 0) return { inserted: 0, errors: 0, rejectedByPolicy: 0 };

  // Free-access-sources-only gate: a job never reaches the jobs table unless
  // its source's access_status is approved right now, regardless of what
  // the fetcher itself decided. See jobs/shared/sourcePolicy.js.
  const { allowed: jobs, rejected } = await filterByPolicy(rawJobs);
  if (jobs.length === 0) return { inserted: 0, errors: 0, rejectedByPolicy: rejected.length };

  let inserted = 0;
  let errors   = 0;

  for (let i = 0; i < jobs.length; i += 50) {
    const batch = jobs.slice(i, i + 50);
    const { error } = await supabase.from('jobs').insert(batch);

    if (error) {
      // source_url unique constraint violation = silent dup — not a real error
      if (error.message?.includes('jobs_source_url_unique') || error.code === '23505') {
        console.log(`  ℹ️  Batch ${Math.floor(i/50)+1}: some URL-level dups skipped (constraint)`);
        // Try inserting one by one to save non-duplicate jobs in the batch
        for (const job of batch) {
          const { error: e2 } = await supabase.from('jobs').insert([job]);
          if (!e2) inserted++;
          else if (!e2.message?.includes('jobs_source_url_unique') && e2.code !== '23505') errors++;
        }
      } else {
        console.error(`  ❌ Batch insert error:`, error.message);
        errors++;
      }
    } else {
      inserted += batch.length;
      console.log(`  ✅ Inserted batch ${Math.floor(i/50)+1}: ${inserted} total`);
    }

    // Small delay between batches
    if (i + 50 < jobs.length) await new Promise(r => setTimeout(r, 100));
  }

  return { inserted, errors, rejectedByPolicy: rejected.length };
};

// Expire jobs older than 30 days
// IMPORTANT: Skip Tier 1 sources (greenhouse, lever, ashby) — these are
// managed by source-comparison expiry in their own fetchers, not age-based.
// Age-based expiry only applies to aggregator sources (himalayas, remotive etc.)
const TIER1_SOURCES = ['greenhouse', 'lever', 'ashby', 'batch_import'];

const expireOldJobs = async () => {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);

  const { data, error } = await supabase
    .from('jobs')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .lt('posted_date', cutoff.toISOString())
    .not('source', 'in', `(${TIER1_SOURCES.map(s => `"${s}"`).join(',')})`)
    .select('id');

  const count = data?.length || 0;
  if (error) console.error('⚠️  Expire jobs error:', error.message);
  else if (count > 0) console.log(`🗑️  Expired ${count} aggregator jobs older than 30 days`);
  else console.log('🗑️  No aggregator jobs to expire (Tier 1 sources managed separately)');
  return count;
};

// Expires any active job (any source, including batch_import) whose
// admin-set expires_at has passed. This is the ONLY expiry mechanism for
// batch_import jobs — they're excluded from the age-based expireOldJobs()
// above since a one-off manually entered listing is never re-crawled, so it
// has no natural "still exists at the source" signal the way the other Tier
// 1 sources do. A job with no expires_at set (null) never auto-expires here.
const expireDurationJobs = async () => {
  const { data, error } = await supabase
    .from('jobs')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .not('expires_at', 'is', null)
    .lt('expires_at', new Date().toISOString())
    .select('id');

  const count = data?.length || 0;
  if (error) console.error('⚠️  Expire duration jobs error:', error.message);
  else if (count > 0) console.log(`🗑️  Expired ${count} job(s) past their set duration`);
  return count;
};

// Expires any active job (any source EXCEPT batch_import) that's been live
// for 30+ days and has never received a single application. batch_import
// jobs are excluded - an admin personally chose to feature those, so slow
// applications shouldn't auto-remove them; an admin can remove one by hand
// if they want to. This catches something none of the other expiry
// mechanisms do: a job that's still genuinely listed at its source (so
// source-comparison expiry never triggers) but is simply getting no
// traction - dead weight in the job list even though the link still works.
const NO_INTEREST_DAYS = 30;

const expireNoInterestJobs = async () => {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - NO_INTEREST_DAYS);

  const { data: candidates, error: findErr } = await supabase
    .from('jobs')
    .select('id')
    .eq('status', 'active')
    .neq('source', 'batch_import')
    .lt('posted_date', cutoff.toISOString());
  if (findErr) { console.error('⚠️  Expire no-interest jobs error:', findErr.message); return 0; }
  if (!candidates?.length) return 0;

  const candidateIds = candidates.map(j => j.id);
  const { data: applied, error: appliedErr } = await supabase
    .from('job_applications')
    .select('job_id')
    .in('job_id', candidateIds);
  if (appliedErr) { console.error('⚠️  Expire no-interest jobs error (applications lookup):', appliedErr.message); return 0; }

  const appliedIds = new Set((applied || []).map(a => a.job_id));
  const noInterestIds = candidateIds.filter(id => !appliedIds.has(id));
  if (!noInterestIds.length) return 0;

  const { data, error } = await supabase
    .from('jobs')
    .update({ status: 'expired' })
    .in('id', noInterestIds)
    .select('id');

  const count = data?.length || 0;
  if (error) console.error('⚠️  Expire no-interest jobs error:', error.message);
  else if (count > 0) console.log(`🗑️  Expired ${count} job(s) with zero applications after ${NO_INTEREST_DAYS} days`);
  return count;
};

// Runs at the end of every fetch cycle, right after all the expire* steps
// above: any job that's now sitting at status:'expired' (however it got
// there this run - source no longer lists it, past its duration, no
// applications after 30 days, or a dead apply link, confirmed by the same
// link-checker cron regardless of source) gets permanently removed UNLESS
// a member has actually saved it or applied to it. Referenced jobs stay in
// the table as 'expired' (already invisible to browsing, since getJobs()
// only returns 'active') so a member's Saved Jobs / My Applications
// history is never broken. Applies to every source uniformly, including
// batch_import (screenshot-imported jobs) - a dead link is a dead link
// regardless of who posted it, and the admin's own Post Jobs review queue
// already filters these out of its active view, so there's no separate
// admin-curated-content safety net needed here anymore.
const deleteUnappliedExpiredJobs = async () => {
  const { data: candidates, error: findErr } = await supabase
    .from('jobs')
    .select('id')
    .eq('status', 'expired');
  if (findErr) { console.error('⚠️  Delete unapplied expired jobs error:', findErr.message); return { deleted: 0, kept: 0 }; }
  if (!candidates?.length) return { deleted: 0, kept: 0 };

  const candidateIds = candidates.map(j => j.id);
  const [{ data: saved, error: savedErr }, { data: applied, error: appliedErr }] = await Promise.all([
    supabase.from('saved_jobs').select('job_id').in('job_id', candidateIds),
    supabase.from('job_applications').select('job_id').in('job_id', candidateIds),
  ]);
  if (savedErr || appliedErr) {
    console.error('⚠️  Delete unapplied expired jobs error (reference lookup):', (savedErr || appliedErr).message);
    return { deleted: 0, kept: 0 };
  }

  const referencedIds = new Set([...(saved || []).map(r => r.job_id), ...(applied || []).map(r => r.job_id)]);
  const deletableIds = candidateIds.filter(id => !referencedIds.has(id));
  const keptCount = candidateIds.length - deletableIds.length;
  if (!deletableIds.length) return { deleted: 0, kept: keptCount };

  await recordPurgedJobs(deletableIds, 'auto: expired, no saves/applications');

  const { error: delErr } = await supabase.from('jobs').delete().in('id', deletableIds);
  if (delErr) { console.error('⚠️  Delete unapplied expired jobs error:', delErr.message); return { deleted: 0, kept: keptCount }; }

  console.log(`🗑️  Deleted ${deletableIds.length} expired job(s) with no saves/applications${keptCount ? ` (kept ${keptCount} referenced by a member's history)` : ''}`);
  return { deleted: deletableIds.length, kept: keptCount };
};

// Permanent memory of every job ever hard-deleted from `jobs`, however it
// happened (this automatic no-interest cleanup, or the admin
// purge-expired-jobs route). Once a job's row is gone, the leads fetchers'
// "already exists" check (shared/existingJobsFilter.js) has nothing left in
// `jobs` to match against - without this table, a deleted job's URL could
// quietly resurface as a "new" lead on a later scan, as if it had never been
// reviewed at all. Best-effort: logged on failure, never blocks the delete
// itself (losing the safety net is better than jobs piling up undeletable).
const recordPurgedJobs = async (jobIds, reason) => {
  if (!jobIds.length) return;
  const { data: rows, error: fetchErr } = await supabase
    .from('jobs')
    .select('source_url, apply_link, title, company, posted_date')
    .in('id', jobIds);
  if (fetchErr) { console.error('⚠️  Could not snapshot jobs before purge (history record skipped):', fetchErr.message); return; }
  if (!rows?.length) return;

  const historyRows = rows
    .filter(j => j.source_url || j.apply_link)
    .map(j => ({
      source_url: j.source_url || null,
      apply_link: j.apply_link || null,
      title: j.title || null,
      company: j.company || null,
      original_posted_date: j.posted_date || null,
      purge_reason: reason,
    }));
  if (!historyRows.length) return;

  const { error: insErr } = await supabase.from('purged_job_history').insert(historyRows);
  if (insErr) console.error('⚠️  Could not save purge history (leads dedup for these URLs won\'t be permanent):', insErr.message);
};

module.exports = { dedupKey, loadExistingJobs, filterDuplicates, insertJobs, expireOldJobs, expireDurationJobs, expireNoInterestJobs, deleteUnappliedExpiredJobs, recordPurgedJobs };