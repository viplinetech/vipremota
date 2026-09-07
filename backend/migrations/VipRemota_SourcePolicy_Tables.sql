-- Source-access policy engine (Phase 1: policy engine + gating existing
-- sources). One row per job source (not per job). Enforced by
-- backend/jobs/shared/sourcePolicy.js before any job from that source is
-- ever inserted - see that file for the exact gating logic.

create table if not exists source_policies (
  id                                        uuid primary key default gen_random_uuid(),
  source_key                                text not null unique, -- matches jobs.source, e.g. 'greenhouse'
  source_name                               text not null,
  source_domain                             text,
  source_type                               text not null default 'aggregator', -- ats_board | agency_board | aggregator | manual
  access_status                             text not null default 'unknown',
  requires_account                          boolean not null default false,
  requires_subscription                     boolean not null default false,
  requires_payment                          boolean not null default false,
  full_listing_visible_without_payment      boolean,
  application_link_visible_without_payment  boolean,
  direct_employer_link_available            boolean,
  last_checked_at                           timestamptz,
  next_review_at                            timestamptz,
  evidence_url                              text,
  evidence_text                             text,
  manually_verified                         boolean not null default false,
  notes                                     text,
  imported_count                            integer not null default 0,
  rejected_count                            integer not null default 0,
  created_at                                timestamptz not null default now(),
  updated_at                                timestamptz not null default now()
);

create table if not exists source_policy_audit_log (
  id            uuid primary key default gen_random_uuid(),
  source_key    text not null,
  changed_field text not null,
  old_value     text,
  new_value     text,
  changed_by    text, -- admin email/id, or 'system' for automatic health-check demotions
  changed_at    timestamptz not null default now()
);

create index if not exists idx_source_policy_audit_log_source_key on source_policy_audit_log (source_key);

-- Seed rows for every source currently active in the fetch pipeline
-- (backend/jobs/index.js FETCHERS array), plus batch_import. Statuses below
-- are backed by a live check performed this session (see chat) - each
-- fetched a real sample job page from the source with no auth and scanned
-- for payment/subscription/login-wall language; none was found, and each
-- returned a real application path. Re-verify periodically regardless -
-- access policies can change without notice.
insert into source_policies
  (source_key, source_name, source_domain, source_type, access_status,
   requires_account, requires_subscription, requires_payment,
   full_listing_visible_without_payment, application_link_visible_without_payment,
   direct_employer_link_available, last_checked_at, evidence_url, evidence_text,
   manually_verified, notes)
values
  ('greenhouse', 'Greenhouse (curated companies)', 'boards-api.greenhouse.io', 'ats_board', 'free_full_access',
   false, false, false, true, true, true, now(),
   'https://job-boards.greenhouse.io/canonical/jobs/4581200',
   'Live-fetched a real job page with no auth: HTTP 200, no subscription/paywall/login-wall phrases found, application form present. Greenhouse job boards are a documented free public ATS with no job-seeker paywall.',
   true, 'Public developer API (developers.greenhouse.io), no auth required, direct employer application page.'),

  ('scalearmy', 'ScaleArmy (Ashby)', 'jobs.ashbyhq.com', 'agency_board', 'free_full_access',
   false, false, false, true, true, true, now(),
   'https://api.ashbyhq.com/posting-api/job-board/Scale%20Army%20Careers',
   'Verified via Ashby''s own public job-board API during this session (used for both fetching and link-health checks) - no auth, no paywall, direct apply flow.',
   true, 'Ashby-hosted agency board. Uses shared/ashby.js pipeline.'),

  ('talentsafari', 'TalentSafari (Ashby)', 'jobs.ashbyhq.com', 'agency_board', 'free_full_access',
   false, false, false, true, true, true, now(), null,
   'Same Ashby posting-api pipeline as ScaleArmy/TheGlobalTalentCo - shared/ashby.js. No paywall on Ashby-hosted boards.',
   false, 'Not individually spot-checked this session - inherits verification from the shared Ashby pipeline (scalearmy). Recommend a direct spot-check before treating as fully manually_verified.'),

  ('theglobaltalentco', 'TheGlobalTalentCo (Ashby)', 'jobs.ashbyhq.com', 'agency_board', 'free_full_access',
   false, false, false, true, true, true, now(), null,
   'Same Ashby posting-api pipeline as ScaleArmy/TalentSafari - shared/ashby.js. No paywall on Ashby-hosted boards.',
   false, 'Not individually spot-checked this session - inherits verification from the shared Ashby pipeline (scalearmy). Recommend a direct spot-check before treating as fully manually_verified.'),

  ('workingnomads', 'Working Nomads', 'workingnomads.com', 'aggregator', 'free_full_access',
   false, false, false, true, true, false, now(),
   'https://www.workingnomads.com/job/go/1822420/',
   'Live-fetched a real job page with no auth: HTTP 200, no subscription/paywall/login-wall phrases found. IMPORTANT: the stored link is a workingnomads.com click-through ("/job/go/...") that redirects to a Working Nomads-hosted "confirm-location" interstitial, not directly to the employer''s own application page - direct_employer_link_available is false pending a fetcher change to extract the true external URL.',
   false, 'Free to browse/apply with no paywall, but does not currently satisfy "direct employer link preferred" - flagged for a fetcher-level fix, not a source-access gating issue.'),

  ('batch_import', 'Manual Batch Import', null, 'manual', 'manually_approved',
   false, false, false, true, true, true, now(), null,
   'Every job is a screenshot personally reviewed and approved by a VipRemota admin before import (see batchImportRoute.js) - there is no automated source to verify, the human review IS the verification.',
   true, 'Always manually_approved by definition - each job is individually admin-reviewed, not auto-imported from a crawled source.')
on conflict (source_key) do nothing;
