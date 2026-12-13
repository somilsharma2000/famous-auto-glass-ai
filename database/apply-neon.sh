#!/bin/sh
# Apply Postgres schema to Neon (free, no card) and verify.
# Usage: DATABASE_URL='postgres://...' sh database/apply-neon.sh
# Needs psql client. Idempotent: safe to re-run.
# HONEST LIMIT: API does not use Postgres yet (SQLite). This only proves
# schema + RLS on the real instance before driver wiring.
set -eu
: "${DATABASE_URL:?set DATABASE_URL from Neon dashboard}"
cd "$(dirname "$0")/.."
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "SELECT count(*) AS tables FROM information_schema.tables WHERE table_schema='public';"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname IN ('leads','calls','customers') ORDER BY relname;"
echo "Schema applied. Next: RLS tenant test with a non-owner role before real data."
