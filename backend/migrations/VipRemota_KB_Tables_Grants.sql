-- Fixes "permission denied for table kb_articles" — grants the backend's
-- service_role full access to the two Knowledge Base tables. Safe to
-- re-run.

grant all privileges on table kb_articles to service_role;
grant all privileges on table faq_unanswered_log to service_role;
