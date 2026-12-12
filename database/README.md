# Database — PostgreSQL FINAL (D1 rejected)
One authoritative database: **PostgreSQL** (final, P0 audit 2026-12-13).
Reason: multi-tenant SaaS future, RLS tenant isolation, complex relations,
reporting, provider portability. Cloudflare D1 is REJECTED as primary —
do not build a second primary database. Cloudflare may host Pages/Workers/
Queues/R2 (files only); business records live in Postgres.
Old US$34–55/mo estimate assumed D1: recalc with managed Postgres before
quoting the client. Not a fixed price.

Records separate: tenants, users, customers, vehicles, calls, leads, quotes,
jobs, notifications, webhook_events, outbox, customer_activity, audit_log.
Requirements: versioned migrations, idempotent webhooks, duplicate/out-of-order
protection, state-machine validation, backups + restore test, export/deletion,
PII-safe logs. Customer phone match only suggests — never auto-merge records.

## Status (2026-12-13)
- `schema.sql`: Postgres DDL, tenant-scoped composite FKs, real RLS policies
  (ENABLE+FORCE, app.tenant_id), webhook_events/outbox/users/customer_activity,
  `price_promised_by_ai` CHECK = false, unique (tenant_id, provider_call_id).
- DESIGN ONLY — not applied to hosted Postgres, not executed against Postgres
  in this environment (no psql available). First hosted step: apply + RLS tests.
- Local API mirrors tables in SQLite with atomic transactions, tenant
  filtering, token roles (owner/technician/ai); tests pass locally.
