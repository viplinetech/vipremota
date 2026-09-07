'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Permanent Lead Review History
//
// Records every lead an admin has ever dismissed or imported/published, the
// moment that decision is made - completely separate from the job_leads row
// itself. This is what protects a reviewed lead from resurfacing even after
// its job_leads row is gone (via the "Clear Dismissed/Imported History"
// admin action) - clearing history is meant to tidy up the review queue's
// UI, never to erase the fact that a URL was already looked at.
//
// Without this, protection for a dismissed/imported lead would live ONLY in
// its job_leads row (blocked from re-insertion by the apply_link unique
// constraint) - delete that row, and the memory is gone with it.
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../../config/db');

// status: 'dismissed' | 'imported'
const recordLeadReviewed = async (lead, status, extra = {}) => {
  if (!lead?.apply_link) return;
  const row = {
    apply_link:  lead.apply_link,
    title:       lead.title || null,
    company:     lead.company || null,
    status,
    reviewed_by: extra.reviewedBy || null,
    notes:       extra.notes || null,
  };
  const { error } = await supabase
    .from('lead_review_history')
    .upsert([row], { onConflict: 'apply_link', ignoreDuplicates: false });
  if (error) console.error('  [lead-history] ⚠️  Could not save permanent review record (this lead could resurface if its job_leads row is later cleared):', error.message);
};

module.exports = { recordLeadReviewed };
