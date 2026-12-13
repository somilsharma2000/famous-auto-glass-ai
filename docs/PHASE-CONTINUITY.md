# Phase Continuity — Famous Auto Glass (2026-12-13)

Rule: phases in order, Guardian/Devil audit before next phase, proof
per phase, no phase claimed done on code existence alone. Departments
separate, then combined.

| Phase | Scope | Status | Proof / blocker |
|---|---|---|---|
| 0 Discovery/audit | Master production + financial + revenue audits | DONE (audit) | MASTER-PRODUCTION-AUDIT.md; verdict NOT safe for real calls |
| 1 Design | Domain, roles, workflows, schema, state machines, failure register | DONE-local | DOMAIN-MAP.md, schema.sql design; Postgres drift still open (F-17) |
| 2 Foundation | Repo, env, migrations, auth, core API, logging, CI, backup | IN PROGRESS | This batch: F-06 malformed tokens, F-07 session revalidation, F-16 outbox poison, F-12 price floor, F-13 past-booking — tests 95 pass. Batch2: schema drift synced both ways + drift gate test, migration 0002, RLS test script (hosted run BLOCKED), CI=npm test full + api syntax. Batch3: structured JSON logging (redacted, req-id), /ready readiness, deploy SHA pin (/health + /ready + api/health), security headers, body timeout. Open: hosted PG/RLS run, backup/restore drill (external) |
| 3 Core backend | Customers, calls, leads, quotes, jobs, notifications, recovery | PARTIAL-local | E2E 15/15 local; hosted proof BLOCKED |
| 4 Voice AI | Agent, tools, knowledge, routing, transfer/voicemail, evals | PARTIAL | Founder voice/latency gate FAILED (6–7s, got-it opener); builder≠repo drift; carrier BLOCKED client |
| 5 Dashboard | Technician + admin all actions | PARTIAL-local | Cards/pipeline/admin present; server auth/hosted API BLOCKED |
| 6 Hardening | Security, privacy, load, regression, restore, cost | NOT STARTED as phase | P0 fixes applied; load/restore/360 BLOCKED |
| 7 Controlled launch | Limited traffic, monitoring | BLOCKED | Client carrier/info/payment + all gates |

## Next batch
Phase 2 local remainder DONE (logging/readiness/SHA). External only:
hosted PG apply + RLS non-owner run + backup/restore drill.
Phase 3 backend hardening: body timeout, security headers, F-08 AI permission cap, F-13 cancel cascade, F-11 erasure call PII, F-15 WAL/indexes/pagination. Proof node 104 + E2E 15 + voice 15 + QA 21 (2026-12-13). Devil: hosted/carrier proof still BLOCKED, not production.
Guardian/Devil gate: regression green (102 node + E2E 15 + voice 15 +
QA 21 on 2026-12-13). Devil notes: /ready is public (booleans only, no
values); access log records pathname only, never query/body/PII.

Phase 5 dashboard/admin hardening (2026-12-13, Phase 4 voice gate
founder-blocked, skipped): U7 30s polling (hidden-paused) + stale
banner + new-lead toast; U11 call tap no longer marks CONTACTED
(attempted≠contacted), WhatsApp popup-blocked + consent-No gates;
U13 Toronto TZ/night, preferred_timing/message_consent mapped,
limit=200 + total shown (no silent truncation); U19 keyboard
Enter/Space card + Escape. Admin device-local honesty verified.
Proof: tests/phase5-dashboard.test.js + full npm test green.
Devil: server auth/hosted API/admin server settings still BLOCKED
external; polling is not realtime push; sample mode still public.

Phase 6 hardening local batch (2026-12-13): production/hosted CORS
fail-closed (never wildcard), CSP default-src none, 50-parallel
health load proof. Proof: node 110 pass, E2E 15/15, voice 15, QA 21.
Devil: hosted load/restore/360-call/carrier still BLOCKED external;
local load is not production load proof.
