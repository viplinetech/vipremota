-- Registers the Remote.com fetcher (backend/jobs/fetchers/remoteCom.js,
-- source_key: remote_com) in the source-access policy table, otherwise
-- sourcePolicy.js blocks it as an unverified source by default.

insert into source_policies
  (source_key, source_name, source_domain, source_type, access_status,
   requires_account, requires_subscription, requires_payment,
   full_listing_visible_without_payment, application_link_visible_without_payment,
   direct_employer_link_available, last_checked_at, evidence_url, evidence_text,
   manually_verified, notes)
values
  ('remote_com', 'Remote.com', 'remote.com', 'ats_board', 'free_full_access',
   false, false, false, true, true, true, now(),
   'https://remote.com/jobs/all',
   'Live-fetched with no auth/session/cookies: HTTP 200, full job listings and detail pages server-rendered directly into the HTML (verified via plain axios request, no JS execution needed). Each job''s detail page includes a schema.org JobPosting JSON-LD block with an explicit applicantLocationRequirements country list - for "Anywhere"-tagged roles this listed ~195 countries including Nigeria by name, a structural confirmation of real eligibility rather than an inferred one.',
   true, 'Remote.com is Remote Technology Inc.''s own job board (an EOR/HR platform) - this is the employer-side hosted listing, same relationship as an Ashby/Greenhouse board, not a third-party aggregator repost. No source-comparison expiry is used for this source (see file header comment in remoteCom.js) since only a bounded number of listing pages are scanned per run - staleness is instead caught by the dead-link checker.')
on conflict (source_key) do nothing;
