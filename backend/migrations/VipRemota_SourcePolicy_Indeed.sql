-- Registers the International Remote (JSearch) fetcher
-- (backend/jobs/fetchers/jsearchIndeed.js, source_key: jsearch_global) in
-- the source-access policy table, otherwise sourcePolicy.js blocks it as an
-- unverified source by default. Supersedes the earlier Indeed-only version
-- of this file - if you already ran that one with source_key
-- 'jsearch_indeed', that row is now unused and can be left alone or deleted.

insert into source_policies
  (source_key, source_name, source_domain, source_type, access_status,
   requires_account, requires_subscription, requires_payment,
   full_listing_visible_without_payment, application_link_visible_without_payment,
   direct_employer_link_available, last_checked_at, evidence_url, evidence_text,
   manually_verified, notes)
values
  ('jsearch_global', 'International Remote (JSearch)', null, 'aggregator', 'free_full_access',
   false, false, false, true, true, true, now(), null,
   'Sourced through RapidAPI''s JSearch (Google for Jobs aggregator), spanning LinkedIn/Indeed/Glassdoor/ZipRecruiter/etc - not scraped from any of those sites directly, avoiding the ToS/legal risk of scraping them, none of which offer a free public API. Every job is pre-filtered in the fetcher itself to job_apply_is_direct=true, meaning only listings with a real direct employer application link are ever imported - LinkedIn/Indeed''s account-gated "Easy Apply" flow is excluded entirely before a job ever reaches this table.',
   true, 'The paid cost here is VipRemota''s own RapidAPI/JSearch subscription (backend infrastructure) - the job seeker never pays, subscribes, or creates an account on any of the source platforms to view or apply. Queries are biased toward US/UK-origin listings using explicit "work from anywhere/global remote/worldwide" phrasing, then every result still goes through the full geo/visa/scam validation pipeline. New jobs from this source land as draft pending normal admin review, same as other Tier 3 aggregators.')
on conflict (source_key) do nothing;
