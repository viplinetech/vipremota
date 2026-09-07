-- Run once in the Supabase SQL editor.
-- Converts "Job Type" and "Remote Setup" from single-value text fields to
-- multi-select jsonb arrays (matching how job_categories/skills already
-- work) - a job seeker can genuinely be open to more than one contract
-- type (e.g. Full-time AND Contract) or work arrangement at once, which a
-- single-select field structurally couldn't express.
--
-- New plural columns are added rather than the old ones being altered in
-- place, and existing single values are backfilled into them - the old
-- contract_type/remote_setup text columns are left untouched (non-
-- destructive) and simply stop being written to going forward.

alter table public.users add column if not exists contract_types jsonb not null default '[]'::jsonb;
alter table public.users add column if not exists remote_setups jsonb not null default '[]'::jsonb;

update public.users
set contract_types = to_jsonb(array[contract_type])
where contract_type is not null and contract_type <> '' and contract_types = '[]'::jsonb;

update public.users
set remote_setups = to_jsonb(array[remote_setup])
where remote_setup is not null and remote_setup <> '' and remote_setups = '[]'::jsonb;
