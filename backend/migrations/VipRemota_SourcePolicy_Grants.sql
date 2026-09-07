-- Fixes "permission denied for table source_policies" - grants the
-- backend's service_role full access to the source-policy tables. Safe to
-- re-run.

grant all privileges on table source_policies to service_role;
grant all privileges on table source_policy_audit_log to service_role;
