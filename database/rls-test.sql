-- RLS proof script: run as NON-owner app role on hosted Postgres.
-- Expect: tenant A sees only A rows; unset tenant sees 0. BLOCKED until hosted PG.
-- Usage: psql "$DATABASE_URL" -v tenant_a=<uuid> -v tenant_b=<uuid> -f database/rls-test.sql
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('app.tenant_id', :'tenant_a', true);
SELECT count(*) AS leads_visible_to_a FROM leads;
SELECT count(*) AS foreign_leads_visible FROM leads WHERE tenant_id <> :'tenant_a'::uuid;
ROLLBACK;
BEGIN;
SELECT count(*) AS leads_visible_unset FROM leads;
ROLLBACK;
