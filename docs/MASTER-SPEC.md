# Famous Auto Glass — Master Specification (consolidated)

Source: founder-pasted master spec 2026-12-12 (23 sections) + founder direct rulings same day.
This file is the single consolidated spec. Research detail in workspace research/01–08 (outside repo). Rules in RULES.md.

## P0 audit corrections (2026-12-13, override below where conflict)
- PostgreSQL FINAL authoritative DB; D1 rejected, no second primary.
- Repo public: https://github.com/somilsharma2000/famous-auto-glass-ai
- Backend local built (atomic tx, webhook ledger, outbox, tenant isolation,
  roles; 10/10 + P0 6/6 + E2E 15/15), dashboard API-wired local,
  LiveKit skeleton built. None of this is hosted/production yet.
- Recording disclosure only if recording enabled+approved; no warranty
  claim until client approves written wording.
- Old US$34–55/mo estimate assumed D1: recalc with Postgres, not fixed price.

## Founder rulings that override the pasted spec where they conflict
- Build NOW, demo first; client pays if demo succeeds. Charges not decided yet.
- Female voice; English demo FIRST, then Punjabi/Hindi/French/Spanish auto-detect (founder ruling 2026-12-12/13). Punjabi OSS voice unsolved — native test gate before live.
- Simple language with founder; no proposal pitch.
- AI greeting at 11–15s acceptable.

## Product
AI receptionist + lead management + technician operations. Minimum conversation, maximum outcome.
No fake buttons/integrations, no invented data, no production deploy without authorization,
no integration claimed working until tested with actual provider.

## Architecture (modular monolith, one voice platform only)
- Telephony/routing: Telnyx SIP (founder route 2026-12-13; Canada number pending account Verified; client carrier unknown = blocker for real-number routing).
- Voice AI: LiveKit Agents open-source FINAL (supersedes ElevenLabs/Vapi/managed; revisit only on measured real-call failure). OSS STT/TTS + API LLM brain.
- Backend Node API, PostgreSQL FINAL (migrations, RLS), dashboard web app, outbox job queue, GitHub, unit/integration/E2E/voice tests, structured logs/monitoring. Detail: docs/BACKEND.md.
- AI tools narrow + authenticated; backend validates/authorizes; no unrestricted DB access.

## Routing (America/Toronto, DST aware)
Mon–Sat 8 AM–10 PM, Sun 10 AM–4 PM: ring human ~10s, then AI. Outside: AI immediate.
Prevent simultaneous answer, loops, duplicate transfers; distinguish human/voicemail/busy/rejected;
record outcomes; configured timeout != exact result, test carrier behaviour.

## Conversation
Short greeting, intent, urgency, only missing essential fields, backend action, truthful next step.
Fields: name, callback phone (confirm caller ID), email if needed, year/make/model/trim, VIN optional,
service, damage, city/postal/intersection, mobile?, preferred timing. Read-back phone/email/VIN.
Never promise price/date/warranty/availability/insurance coverage. Approved knowledge only, versioned.

## Urgency
Normal / High priority (today) / Accident-related (flag+notify) / Critical safety (injury/danger -> "call 911 now" immediately).
"Urgent" alone != critical. Accident != emergency. Never claim emergency services contacted.
Urgent: persist partial lead, notify parallel, transfer per rules, record real outcome, backup + follow-up if no answer.

## Records & lifecycles (separate: calls, customers, leads, quotes, jobs)
Lead: NEW→CONTACTED→QUOTE_PENDING→QUOTE_SENT→APPROVED/DECLINED→CLOSED (+NEEDS_REVIEW, UNREACHABLE, DUPLICATE_REVIEW, CANCELLED).
Call: INITIATED/RINGING_HUMAN/HUMAN_ANSWERED/AI_ANSWERED/TRANSFERRED/COMPLETED/DISCONNECTED/FAILED.
Job: PENDING_SCHEDULING→SCHEDULED→ASSIGNED→EN_ROUTE→IN_PROGRESS→WAITING_FOR_PARTS/CUSTOMER→CALIBRATION_REQUIRED→COMPLETED/CANCELLED.
Valid transitions enforced; idempotency; provider call IDs unique; UTC stored, Toronto displayed.

## Dashboard
Technician: simple, no jargon — Today's calls, enquiry card, call customer, send quotation (technician-approved only), job status.
Owner/admin: AI config/status, knowledge, hours, routing, users/roles, notifications, integrations, analytics, evaluations, cost, audit.
All figures from real persisted data; demo data labelled demo.

## Reliability, cost, security
Idempotent webhooks, duplicate/out-of-order handling, retries+backoff+dead-letter, outbox notifications,
circuit breakers, fallback if AI/telephony down, backups+restore test, rollback plan.
Cost: short replies, deterministic rules, relevant knowledge only, no recording by default, usage alerts, cost per completed enquiry.
Privacy: PIPEDA/Ontario review, RBAC least-privilege, webhook verification, secret management, PII-safe logs,
retention/deletion process, no voiceprint biometrics. Recording OFF by default until purpose/notice/consent/retention approved.

## Benchmarks (acceptance targets, spec §17)
Routing/schedule/boundary 100% controlled tests; emergency instruction 100%; no critical from "urgent" alone;
lead persistence 100%; mandatory field accuracy 100% controlled cases; zero duplicate records, unauthorized quote sends,
unsupported claims, unauthorized access, cross-customer access; failed notifications 100% recorded with outcome;
disconnect recovery, mobile workflows, backup restore, critical regression all pass before release.
Plus founder gate: 360 test calls, latency p50 ≤1.5s, lead+alert ≤60s.

## Phases
0 Discovery/feasibility (carrier, hours, services, volume, privacy, voice+routing prototype)
1 Design (domain, roles, workflows, schema, APIs, state machines, failure register, acceptance tests)
2 Foundation (repo, env, migrations, auth, core API, logging, CI, backup)
3 Core backend (customers, vehicles, calls, leads, urgency, notifications, quotes, jobs, audit, recovery)
4 Voice AI (agent, tools, knowledge, routing, transfer/voicemail, post-call, evaluations)
5 Dashboard (technician + admin, all actions functional)
6 Hardening (security, privacy, load, regression, recovery, restore, mobile, cost)
7 Controlled launch (limited traffic, daily monitoring, fix critical before expanding)
Demo-first per founder: Phase 0 prototype + technician screen demo before full build.

## Blockers / client info still required
Carrier + number configuration, primary + backup technician numbers, monthly call volume, actual services,
service-area cities/postal codes, exact hours+holidays, warranty wording, mobile/same-day conditions,
ADAS process, parts process, quotation approval authority, appointment/cancellation policy,
recording/transcript policy, retention. Ask owner only what blocks next step.
