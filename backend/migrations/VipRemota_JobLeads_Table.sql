-- Job leads: raw links extracted by the JSearch fetcher, held here for an
-- admin to manually review/verify before using the existing screenshot
-- batch importer to actually publish anything. The JSearch fetcher no
-- longer writes to the jobs table at all - see
-- backend/jobs/fetchers/jsearchIndeed.js.

create table if not exists job_leads (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  company       text,
  apply_link    text not null,
  publisher     text,             -- e.g. 'Indeed', 'LinkedIn', 'Monster' - which platform JSearch sourced it from
  search_query  text,             -- which of the rotating queries surfaced it, e.g. 'remote work from anywhere'
  search_country text,            -- which country bias the search used, e.g. 'us'
  posted_at     timestamptz,      -- the job's own posted date, from JSearch
  fetched_at    timestamptz not null default now(),
  status        text not null default 'pending', -- pending | dismissed | imported
  reviewed_at   timestamptz,
  reviewed_by   text,
  notes         text,
  unique (apply_link)
);

create index if not exists idx_job_leads_status on job_leads (status);

grant all privileges on table job_leads to service_role;
