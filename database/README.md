# Database (decision pending — Postgres recommended)
One authoritative database only. Recommendation: PostgreSQL (Supabase managed option) because multi-tenant SaaS, complex relations, reporting, transactions, RLS tenant isolation. Cloudflare D1 cheaper for 1 shop but no RLS, 10GB cap, Workers-only — migrating later is the expensive path. R2 = file/object storage only, not database.
Records kept separate: calls, customers, vehicles, leads, quotes, jobs, technicians, notifications, audit logs, usage/cost.
Requirements: migrations versioned, idempotent webhooks, duplicate/out-of-order protection, state-machine validation, backups + restore test, data export/deletion, PII-safe logs.
Schema NOT created yet — architecture freeze first.

## Phase 3 update (2026-12-13)
- `schema.sql` written: Postgres DDL for tenants/customers/vehicles/calls/leads/
  quotes/jobs/notifications/audit_log, tenant_id everywhere, RLS policy template,
  `price_promised_by_ai` CHECK = false, unique (tenant_id, provider_call_id).
- Design only — NOT applied to any hosted database. Local API mirrors it in SQLite.
