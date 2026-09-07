-- Run once in the Supabase SQL editor.
-- Lets adminAuth.js revoke every already-issued token for an admin the
-- moment their password changes (not just log the current tab out
-- client-side) - a token issued before this timestamp is rejected even if
-- it hasn't naturally expired yet.
alter table public.admin_users add column if not exists password_changed_at timestamptz;
