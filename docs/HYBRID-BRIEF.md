# Hybrid low-cost architecture brief (founder pasted 2026-12-13)

Goal: lowest practical operating cost, reliable production, hybrid — Cloudflare where best, Supabase/Postgres where relational/security/backup better, open-source where reliable, paid only where necessary. Not cheapest demo; lowest-cost reliable production.

Evaluate per component (16): frontend hosting, backend/API, primary DB, auth, file storage, voice runtime, real-time audio, STT, TTS, LLM, jobs/queues, notifications, monitoring, backups/DR, security/access, analytics.
Candidates: LiveKit Agents + self-hosted LiveKit + SIP + Canadian telephony; Cloudflare Pages/Workers/D1/R2/Queues/Access/Turnstile/WAF; Supabase Free/Pro, self-hosted/managed Postgres; VPS; Vercel only if meaningful advantage.
LiveKit deep eval: SIP, human-first 10s, after-hours AI, latency, barge-in, voice quality, STT/TTS compatibility, English first then Punjabi/Hindi/French/Spanish, reliability/recovery, concurrency, recording privacy, real per-min cost. Do not assume OSS = ElevenLabs quality.
DB: D1 vs Supabase vs Postgres — relational, transactions, concurrency, RLS, multi-tenant, backups/restore, export, free limits, upgrade cost. Distinguish DB storage vs object storage vs compute vs bandwidth vs backups vs request limits.
App data: customers, vehicles, calls, events/transcripts, leads, services, quotes/approvals, jobs/appointments, technicians, notifications, hours, routing, follow-ups, audit, RBAC, AI evals, usage/cost. Separate call/customer/lead/quote/job records. Future multi-tenant, no overengineering.
Security: auth, authorization, tenant isolation, secrets, encryption, rate limit, webhook signatures, idempotency, retries, failed-notification recovery, backup/restore, audit, PII-safe logs, retention/deletion, Canadian privacy. Recording off by default.
Costs: 3 scenarios (demo / small production / multi-business SaaS), workload 100 calls/mo, 3 min avg AI call, ~300 AI min/mo, human-first, small team dashboard. Fixed+variable+infra+AI/STT/TTS+telephony+DB/storage+backup/monitoring, USD+CAD, assumptions, free limits, overages, unverified marked.
Research: official docs/pricing/GitHub licence first. Every recommendation: official site, GitHub, licence, genuinely OSS?, hosting needs, limits/lock-in, migration.
Execution rules: NO code change/install/env/schema/deploy/delete/purchase. Inspect existing repo, preserve work, report access limits honestly.
Deliverable: ONE consolidated report — existing assessment, hybrid architecture, component comparison, final selection+reasons, architecture diagram, call data-flow, DB recommendation+data ownership, security/privacy, deployment, 3-scenario costs, free-tier limits+upgrade triggers, scalability/migration, risks/failures, implementation phases, decisions needing client/provider confirmation. Label each decision VERIFIED / RECOMMENDED / ASSUMPTION / BLOCKED.
After report: present findings, wait explicit approval before implementation/architecture change.
