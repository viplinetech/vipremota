-- Run once in the Supabase SQL editor.
-- Permanent, append-only record of every job ever hard-deleted from `jobs`,
-- so the leads fetchers can tell a purged job apart from a genuinely new one.
create table if not exists public.purged_job_history (
  id uuid primary key default gen_random_uuid(),
  source_url text,
  apply_link text,
  title text,
  company text,
  original_posted_date timestamptz,
  purge_reason text,
  purged_at timestamptz not null default now()
);

create index if not exists purged_job_history_source_url_idx on public.purged_job_history (source_url);
create index if not exists purged_job_history_apply_link_idx on public.purged_job_history (apply_link);

-- Same RLS-grant gotcha you've hit before with other tables (kb_articles,
-- source_policies) - explicit grant to service_role so the backend can read
-- and write it.
grant all privileges on table public.purged_job_history to service_role;

-- Permanent, append-only record of every lead ever dismissed, marked
-- imported, or published - written the moment that decision is made, so it
-- survives the "Clear Dismissed/Imported History" admin action clearing the
-- job_leads row itself. One row per apply_link (upserted, not duplicated).
create table if not exists public.lead_review_history (
  id uuid primary key default gen_random_uuid(),
  apply_link text not null unique,
  title text,
  company text,
  status text not null check (status in ('dismissed', 'imported')),
  reviewed_by text,
  notes text,
  reviewed_at timestamptz not null default now()
);

create index if not exists lead_review_history_apply_link_idx on public.lead_review_history (apply_link);

grant all privileges on table public.lead_review_history to service_role;
