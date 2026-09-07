-- Column required for duration-based auto-archiving of manually/batch
-- imported jobs (backend/jobs/shared/deduplicator.js expireDurationJobs,
-- backend/routes/batchImportRoute.js). Safe to re-run.

alter table jobs add column if not exists expires_at timestamptz;

-- Speeds up the "which active jobs have passed their expiry" scan.
create index if not exists idx_jobs_expires_at on jobs (expires_at) where expires_at is not null;
