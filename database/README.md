# Database (decision pending — Postgres recommended)
One authoritative database only. Recommendation: PostgreSQL (Supabase managed option) because multi-tenant SaaS, complex relations, reporting, transactions, RLS tenant isolation. Cloudflare D1 cheaper for 1 shop but no RLS, 10GB cap, Workers-only — migrating later is the expensive path. R2 = file/object storage only, not database.
Records kept separate: calls, customers, vehicles, leads, quotes, jobs, technicians, notifications, audit logs, usage/cost.
Requirements: migrations versioned, idempotent webhooks, duplicate/out-of-order protection, state-machine validation, backups + restore test, data export/deletion, PII-safe logs.
Schema NOT created yet — architecture freeze first.
