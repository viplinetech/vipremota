-- Approves the 'ashby' and 'breezy' sources, both already live in the fetch
-- pipeline (backend/jobs/index.js FETCHERS) but never given a source_policies
-- row - every job from either has been silently rejected by the source
-- access gate (backend/jobs/shared/sourcePolicy.js: an unregistered source
-- defaults to 'unknown', which is blocked) since the day each fetcher was
-- added. Confirmed live during this session: Breezy's 20four7VA feed alone
-- had 109 valid worldwide jobs waiting, all rejected on every run.
--
-- Both verified live this session with no auth required and a direct
-- employer application link, same trust profile as the already-approved
-- scalearmy/talentsafari/theglobaltalentco rows (which share Ashby's same
-- public posting-api pipeline).

insert into source_policies
  (source_key, source_name, source_domain, source_type, access_status,
   requires_account, requires_subscription, requires_payment,
   full_listing_visible_without_payment, application_link_visible_without_payment,
   direct_employer_link_available, last_checked_at, evidence_url, evidence_text,
   manually_verified, notes)
values
  ('ashby', 'Ashby (curated worldwide-hiring companies)', 'jobs.ashbyhq.com', 'ats_board', 'free_full_access',
   false, false, false, true, true, true, now(),
   'https://api.ashbyhq.com/posting-api/job-board/Replo?includeCompensation=true',
   'Live-fetched Ashby''s public posting-api during this session: HTTP 200, no auth, no paywall/login-wall phrases, direct employer apply link. Same public API already trusted for scalearmy/talentsafari/theglobaltalentco.',
   true, 'Curated list of worldwide-hiring Ashby customers (backend/jobs/fetchers/ashby.js) - was live in FETCHERS with no policy row, blocking every job from this source since the fetcher was added.'),

  ('breezy', 'Breezy HR (20four7VA and other curated agencies)', 'breezy.hr', 'ats_board', 'free_full_access',
   false, false, false, true, true, true, now(),
   'https://20four7va.breezy.hr/json',
   'Live-fetched during this session: public JSON feed with no auth, 109 of 113 open 20four7VA roles tagged worldwide+remote, job detail pages confirmed scrape-able (description present, no paywall). 20four7VA is itself the employer (a VA staffing agency), so the apply link is their own real application page.',
   true, 'Was live in FETCHERS with no policy row, blocking every job from this source since the fetcher was added - 0 jobs ever reached the database despite the feed having 100+ valid worldwide roles on every run.')
on conflict (source_key) do nothing;
