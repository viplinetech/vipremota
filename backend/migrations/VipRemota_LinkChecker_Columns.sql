-- Columns required by the job link-health checker
-- (backend/jobs/shared/linkChecker.js). Safe to re-run.

alter table jobs add column if not exists link_check_fail_count integer not null default 0;
alter table jobs add column if not exists link_check_last_result text;
alter table jobs add column if not exists link_check_last_at timestamptz;

-- Speeds up "oldest/never-checked jobs first" ordering on every cron run.
create index if not exists idx_jobs_link_check_last_at on jobs (link_check_last_at);
