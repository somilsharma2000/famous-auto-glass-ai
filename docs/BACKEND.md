# Backend Documentation — Famous Auto Glass AI Receptionist

Version: 2026-12-13. Honest status: backend built + tested LOCALLY only.
Not hosted, no hosted Postgres yet, no live telephony/alerts. Local ≠ live.

## 1. Architecture (final decisions)
- Voice: LiveKit Agents (open-source route, founder 2026-12-13) + Telnyx SIP
  telephony (Canada number pending account Verified). English demo first,
  then Punjabi/Hindi/French/Spanish auto-detect.
- Backend: Node API (`apps/api/`), dashboard `apps/web/`, voice agent
  `apps/voice-agent/` (Python), brain `packages/business-rules/`, contracts
  `packages/contracts/`.
- Database: **PostgreSQL FINAL** authoritative (D1 rejected, no second
  primary). Cloudflare may host Pages/Workers/Queues/R2 (files) only.
- Voice agent writes ONLY via authorized backend actions — never direct DB.
- Environments separated: Local / Staging / Production (own DB, secrets,
  number, webhooks). Synthetic data in staging only.

## 2. Data flow (one call)
```
Customer dials business number
→ Telnyx routing: shop hours? human rings ~10s → answered: human call
                                     → no answer/busy/failed: LiveKit AI
→ after hours: AI direct
→ AI conversation (rules/knowledge from packages/business-rules)
→ POST /calls (idempotent) → atomic tx: customer+vehicle+call+lead
  +notification+outbox+webhook_event+activity+audit
→ Dashboard card ("Today's calls") + alert via outbox worker (pending build)
→ Technician: Call customer / Send quotation (types price, approves)
→ Job booked → Done
```
Partial lead: saved as soon as name/phone known (urgent: immediately, even
caller-number only) so a dropped call never loses the customer. Callback is
promised to the caller only if the lead actually saved.

## 3. API (apps/api/server.js — local implementation)
All except `/health` need `Authorization: Bearer <token>`; server refuses to
start without token. Tokens map to tenant/role/user (owner/technician/ai);
queries tenant-filtered; cross-tenant = 404, role violation = 403.
- `GET /health` — public, reports mode local.
- `POST /calls` — create call + lead, idempotent by `provider_call_id`
  (duplicate webhook returns existing lead). `price_promised_by_ai: true`
  rejected 422 (AI can never promise price; DB CHECK too).
- `GET /leads?status=NEW` — technician card list (tenant-scoped).
- `PATCH /leads/:id/status` — valid transitions only, else 409.
- `POST /leads/:id/quote` — technician `price_cad`; `approved_by` taken from
  auth identity (spoofing blocked); moves lead to QUOTE_SENT.
Not built yet: job endpoints, alert delivery worker (WhatsApp/email),
hosted login/session, webhook signature verification, rate limiting.

## 4. Routing logic (apps/api/routing.js)
Toronto time (DST-aware): Mon–Sat 8 AM–10 PM, Sun 10 AM–4 PM human-first
~10s (AI greeting 11–15s accepted); otherwise AI direct. Voicemail ≠ human
(AMD machine → AI; completed without screening = ANSWERED_UNVERIFIED).
Optional press-1 human screening (`HUMAN_SCREENING=press1`).
`DIAL_TIMEOUT_SECONDS` default 5 (~10s ring; 10 ≈ 15s greeting trap —
tune on real test number). Sorry-message promises callback only if lead
saved. Nothing yet run on a real carrier call.

## 5. Database (database/schema.sql — design, not yet applied to Postgres)
13 tables: tenants, users, customers, vehicles, calls, leads, quotes, jobs,
notifications, webhook_events, outbox, customer_activity, audit_log.
Tenant-scoped composite FKs; RLS ENABLE+FORCE with `app.tenant_id` policy;
unique `(tenant_id, provider_call_id)`; `recording_url` NULL default
(recording OFF); `price_promised_by_ai` CHECK = false.
Local API mirrors schema in `node:sqlite` for tests. First hosted step:
apply migrations to managed Postgres + RLS/tenant tests + backup/restore
drill. Customer phone match only suggests — never auto-merge records.
UTC stored, Toronto displayed.

## 6. State machines (enforced server-side)
- Lead: NEW→CONTACTED→QUOTE_PENDING→QUOTE_SENT→APPROVED/DECLINED→CLOSED
  (+NEEDS_REVIEW, UNREACHABLE, DUPLICATE_REVIEW, CANCELLED).
- Call: INITIATED/RINGING_HUMAN/HUMAN_ANSWERED/AI_ANSWERED/TRANSFERRED/
  COMPLETED/DISCONNECTED/FAILED.
- Job: PENDING_SCHEDULING→SCHEDULED→ASSIGNED→EN_ROUTE→IN_PROGRESS→
  WAITING_FOR_PARTS/CUSTOMER→CALIBRATION_REQUIRED→COMPLETED/CANCELLED.

## 7. Reliability patterns
Idempotent webhooks + webhook_events ledger (duplicate/out-of-order safe) ·
atomic transactions with rollback · outbox for notifications (retry,
backoff, dead-letter planned) · partial-lead persistence · failed transfer
never reported successful · fallback sorry-message + alert if AI leg dies ·
backups + restore test + rollback (pending hosted) · PII-safe structured
logs · usage/cost alerts (pending).

## 8. Security
RBAC least-privilege (owner/technician/ai roles) · tenant isolation (RLS) ·
secrets never in repo/chat (secure vault; env-injected) · webhook signature
verification + rate limiting (pending) · no voiceprint biometrics ·
recording OFF by default · alerts carry no VIN/unnecessary PII (summary +
secure link) · audit_log on state changes. Privacy: PIPEDA/Ontario review
pending — see `docs/REGULATIONS.md`.

## 9. Tests & evidence (2026-12-13, local)
Backend 10/10 · P0 audit 6/6 (atomicity, crash-simulation, tenant isolation,
spoof block) · routing 7/7 incl. 9/9 Toronto boundaries · E2E journey 15/15
(lead ~5ms local, duplicate=1, 401 unauthorized, 409 invalid jump) ·
voice guards 8/8. Voice latency NOT at target yet (first-audio 2.19s base /
1.42s tiny, clean synthetic; target p50 ≤1.5s). 360-call gate not run.
Run: `node --test apps/api/server.test.js` etc. (see tests/README.md).

## 10. Runbook (when hosted — to complete at hosting step)
- Deploy: staging first, smoke journey (call→lead→alert→quote→job), then prod.
- Incident: AI/telephony down → fallback message + partial lead + team alert;
  DB down → queue webhooks, replay via ledger; bad deploy → rollback.
- Daily: check failed notifications/outbox dead-letters, cost usage, call
  review → mistake list → `docs/FAILURE-REGISTER.md` → rules fix → test.
- Never: edit live directly, switch real number before test-number proof,
  enable recording without approved policy.
