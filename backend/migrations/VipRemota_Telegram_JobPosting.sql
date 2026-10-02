-- Telegram channel auto-posting for job listings. One job can be marked to
-- post to the VipRemota Jobs Telegram channel either immediately or on a
-- schedule; a cron (backend/jobs/telegramPostCron.js) picks up anything due.

alter table jobs
  add column if not exists telegram_status text not null default 'none', -- none | scheduled | posted | failed
  add column if not exists telegram_scheduled_at timestamptz,
  add column if not exists telegram_posted_at timestamptz,
  add column if not exists telegram_error text;

create index if not exists idx_jobs_telegram_scheduled on jobs (telegram_status, telegram_scheduled_at) where telegram_status = 'scheduled';
