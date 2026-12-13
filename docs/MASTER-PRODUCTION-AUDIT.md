# Famous Auto Glass — Master Production Failure Audit

Date: 2026-12-13. Audit-first, evidence-based. Departments kept SEPARATE
(no mix-veg): Dept 1 = production failure audit, Dept 2 = financial /
config / improvement, Dept 3 = revenue / intelligence / perspectives.
Combined + deduplicated + prioritised at the end. Code existing ≠
production-ready. BLOCKED = carrier/provider/credential unavailable.

## Executive verdict

- **NOT safe for real customer calls yet.** Demo assets ~65%,
  production ~40% (unchanged — audit adds evidence, not proof).
- Local logic is genuinely tested: `npm test` 2026-12-13 = node
  **83/83**, E2E **15/15**, voice guards **15**, QA **19**, all green.
  That proves local logic only — zero live carrier, zero hosted
  Postgres/RLS, zero live-call latency/barge-in proof.
- Top blockers (deduplicated, §Combined): builder-vs-repo agent drift,
  never-promise paraphrase bypass, 911/transfer/partial-save unwired,
  voicemail race (AMD dead code), unsigned webhooks in hosted-demo,
  public demo PII + open spend faucet, string-ID cards unclickable,
  hosted dashboard cannot reach hosted API, Postgres design-only,
  repo/deploy reproducibility.

---

# DEPT 1 — Production failure audit

## 1A. Backend / API / DB / auth / webhooks / infra (findings F-01…F-21)

Severity P0=money/data/security before launch, P1=before real
customers, P2=soon. Status: VD=verified defect (reproduced),
R=risk, NI=not implemented, NT=not tested, EXT=external.

| ID | Finding (evidence) | Sev/Lik/Impact | Repro | Solution + required test | Status |
|---|---|---|---|---|---|
| F-01 | Unsigned Twilio webhooks accepted unless mode exactly `production`; Dockerfile sets `hosted-demo` (`server.js:252-256`) | P0/High/toll fraud, harassment, fake leads | hosted-demo, no token → POST /voice/incoming = 200 TwiML (ran) | Fail-closed in every non-local mode; test unsigned=503/403 | VD OPEN |
| F-02 | Signature URL excludes query, duplicate fields collapse; no voice-event dedupe (`server.js:203,258`) | P1/Med/legit callbacks break, replay dup | Signed req + query fails | Sign full URL; record+dedupe CallSid+event; replay test | R OPEN |
| F-03 | Demo leads publicly readable PII, POST spam evicts real, EXPIRE reset retains PII (`api/demo/leads.js:70-99`) | P1/High/privacy harvest | Unauth GET returns name/phone/city | Auth GET, per-lead TTL, Turnstile; unauth=401 test | VD OPEN |
| F-04 | Demo voice token open spend faucet: per-instance in-memory caps, XFF trusted, no provider cap (`api/demo/token.js:21-56`) | P0-fin/High/AI minutes drained | Scale-out multiplies 200/day cap | Shared-store counters, Turnstile, provider budget cap + kill switch; 2-instance cap test | R OPEN |
| F-05 | CORS `*` default, no security headers, plain HTTP, /health discloses config (`server.js:175,283,290`) | P1/Med | Foreign-origin preflight passes | Require ALLOWED_ORIGIN non-local, headers, minimal health | R OPEN |
| F-06 | Malformed API_TOKENS crashes auth 500 / silently zero tokens (`server.js:164-170`) | P1/Med/all auth down | Token entry missing `token` → 500 (ran) | Validate at startup, refuse start; bad-config test | VD OPEN |
| F-07 | Sessions irrevocable, user existence unchecked, no logout (`auth.js:22-41`) | P1/Med/removed tech keeps access 12h | Ghost-owner session → GET /leads 200 (ran) | Session version/denylist or per-request revalidate; deleted-user=401 test | VD OPEN |
| F-08 | Permission override can widen AI role; login limiter proxy/NAT lockout, timing enumeration, password in argv | P2/Low-Med | Config AI + settings.manage | Cap AI to calls.create in code; dummy-hash; stdin password | R OPEN |
| F-09 | Lead lost on drop before save_lead; ≥10s completed assumed saved; misconfig saves nothing (`agent.py:294-348`, `routing.js:248-272`) | P0-rev/High/lost jobs | Details then hang up pre-tool → no lead | Save-on-disconnect partial; ai-result checks DB; drop-at-each-stage test | VD OPEN |
| F-10 | Idempotency first-write-wins: corrected payload silently discarded, hash never compared (`server.js:404-414`) | P1/High/wrong phone kept | 2nd save corrected phone → old kept (ran) | Hash compare → merge/409; correction test | VD OPEN |
| F-11 | PIPEDA erasure incomplete + replay resurrects lead (`server.js:782-805`) | P1/Med/privacy breach | Phone remains in calls; replay → 201 (ran) | Erase calls/webhook/audit IDs, tombstone; erasure drill | VD OPEN |
| F-12 | Quote duplication, confirm-sent on email-queued → duplicate email, price 0.001→500 (`server.js:608-752`) | P1/High/price dispute | Double-click → 2 quotes (ran) | Idempotency key, transactional guard; retry=1 test | VD OPEN |
| F-13 | Booking past dates, double-book race, cancel leaves job SCHEDULED counted booked | P1/Med/phantom jobs | Book 2020 → 201 (ran) | Future/slot validation, unique constraint, cancel cascade | VD OPEN |
| F-14 | Validation gaps 500 / Postgres-poison (lowercase VIN, free-text enums), auto-merge by phone vs schema rule, caller-controlled is_demo | P2/Med | Empty phone edit → 500 (ran) | Shared validator = PG CHECKs; suggest-not-merge; fuzz=400 never 500 | VD OPEN |
| F-15 | Sync SQLite blocks loop, no WAL/indexes, N+1 leads, 200 cap no pagination, global routing hooks | P2/Med/scale ceiling | 10k leads unmeasured | Pragmas+indexes, JOIN, cursor pagination; load test | R OPEN |
| F-16 | One corrupt outbox row kills all alerts; no claim → duplicate emails; channel mismatch stuck PENDING; FAILED invisible (`outbox-worker.js:53-90`) | P1/Med/alerts silently stop | Poison row → throws (ran) | Per-row try, atomic claim, provider idempotency, dead-letter UI | VD OPEN |
| F-17 | Postgres design-only: API SQLite only, DATABASE_URL unused, schema drift (missing columns, manager role, uuid vs slug), RLS never run, no migrations | P0-launch/Certain | Point at real data → drift fails | Driver+migrations+drift fix+RLS non-owner test before real lead | NI/NT OPEN |
| F-18 | No backup/restore/export/retention; Docker SQLite volume not guaranteed | P1/Med/all leads lost | Redeploy without disk | Managed PG backups + timed restore drill | NI OPEN |
| F-19 | Local git unborn/dirty vs deployed files — deploy not reproducible from clone | P0-process/Certain | Clean clone ≠ live | Commit release, deploy SHA, record SHA in health | VD OPEN |
| F-20 | CI weaker than npm test (misses demo/admin tests, api/demo syntax), unpinned actions, no PG/Docker job, loose pins, no lockfile | P1/High/green-but-broken | Break demo test → CI green | CI=npm test+PG+Docker, pinned actions, least-privilege | VD OPEN |
| F-21 | Zero live-provider proof (carrier, voicemail, Resend, LiveKit SIP, Upstash); no staging/rollback/monitoring | P1/Certain at launch | — | Staging test number + scripted live checklist | NT/EXT OPEN |

Modules inventory + endpoints: server.js monolith API, routing.js
TwiML, auth.js scrypt/HMAC, permissions.js, outbox-worker.js Resend,
whatsapp.js wa.me links only (honest), api/demo token+leads,
schema.sql Postgres design, agent.py LiveKit. Missing endpoints:
logout, user/team/settings, export, job cancel/complete, audit read,
dead-letter view.

## 1B. Voice / AI / telephony (findings V1…V21)

| ID | Finding (evidence) | Sev/Lik/Impact | Solution + test | Status |
|---|---|---|---|---|
| V1 | Live demo = builder agent, not repo agent.py; fixes may never reach callers, no version hash (`VOICE-TUNING.md:29`) | P0/High/false confidence | Single deployed agent or auto-sync+hash in admin; live price-probe test | OPEN |
| V2 | Never-promise regex bypassed by paraphrase: "three-fifty", "won't pay a cent", "insurer pays it all", "consider it booked", "lifetime coverage", invented address/identity — all ALLOWED in probe (`agent.py:50-92`) | P0/High/legal/trust | Semantic claim gate + allowlists + 500-paraphrase corpus CI, 0 allowed | OPEN |
| V3 | 911 path prompt-only; classifier runs on LLM summary at save, no transcript interrupt (`agent.py:101-158,223`) | P0/Med/safety | Deterministic transcript watcher, interrupt+911 first; scripted-audio 100% | OPEN |
| V4 | Urgency over/under-fires (negation/tense/metaphor; "urgent"→high vs rule) | P1/High/alert fatigue | Context handling + reason/confidence; labelled corpus | OPEN |
| V5 | No transfer/DTMF-0/end-call/silence/max-duration in code; prompt promises transfer | P0/High/caller trapped/lied to | Transfer tool verified + honest fallback, idle/max caps; test-number matrix | OPEN |
| V6 | Lead saved only at end; corrections after save lost (dedupe returns old) | P0/High/revenue loss | save_partial + upsert merge; drop/correction tests | OPEN |
| V7 | One bad field (misheard VIN) rejects whole lead at backend | P0/High | Quarantine bad field unverified, save rest; fuzz test | OPEN |
| V8 | Prompt ~10k tokens contains banned numbers, multilingual scripts, {{placeholders}}, provider names, founder name (`agent.py:116-122`) | P0/Med-High/leak, latency, cost | Compiled runtime prompt, approved knowledge only; leak probes | OPEN |
| V9 | Routing context never reaches agent; after-hours greeting dead code | P1/Certain/wrong expectations | SIP metadata → deterministic greeting; day/night/Sun test | OPEN |
| V10 | Voicemail race: AMD checked but machineDetection never requested; press-1 off default (`routing.js:128-230`) | P0/High if voicemail on/lost leads | AMD or press-1 after carrier test; voicemail on/off matrix | OPEN/UNPROVEN |
| V11 | Demo leads PII unauthenticated (=F-03, dedupe in Combined) | P0 if store on | Auth GET, minimise, TTL proof | OPEN |
| V12 | Extraction LLM-only; verified flags/features/insurer/consent/timing dropped vs contract | P1/Certain/wrong glass, re-ask | Typed schema = contract, deterministic normalisers, VIN check-digit | OPEN |
| V13 | Caller-ID trusted as identity; shared/spoofed merge strangers; anonymous rejected | P1/Med/privacy | caller vs callback separate, suggest-merge human-confirm | OPEN |
| V14 | Message consent collected then lost; WhatsApp allowed on not-asked (CASL) | P1/Certain | Consent end-to-end, default no-message | OPEN |
| V15 | "Not recorded" vs provider processing unknown; erasure leaves calls/audit; no retention | P1/Med/PIPEDA | Provider DPA/retention verified, honest wording, erasure drill | OPEN |
| V16 | Latency unmeasured: 10k prompt, guard buffers sentences, endpointing unproven, acks unwired, no instrumentation; synthetic 2.19s/1.42s only | P1/High/robot feel | Slim prompt, pin models, per-turn instrumentation, 100-turn p50/p95 | UNPROVEN |
| V17 | Guard false positives ("free to call", "can't guarantee") → non-sequitur replies | P2/Med | Refusal-aware guard; approved corpus 100% pass | OPEN |
| V18 | TZ/DST correct; holidays missing, boundary minute, Sunday 10/11, reports server-midnight | P1/holidays | Holiday calendar wired, Toronto dates everywhere | PARTIAL |
| V19 | SIP context/timeout, no backup number, no spam control, notifyTeam log-only | P1/Med/silent failure | Carrier-tested dispatch, ring-group, alert redundancy ≤60s proof | OPEN/UNPROVEN |
| V20 | Demo token caps per-instance/spoofable (=F-04) | P2/Med | Provider caps, durable store, kill switch | OPEN |
| V21 | price_promised_by_ai hardcoded false — metric can lie | P2/Med/false assurance | Derive from guard log + transcript scan, needs_review flag | OPEN |

## 1C. Frontend / dashboard / admin / ops (findings U1…U21)

| ID | Finding (evidence) | Sev/Lik/Impact | Solution + test | Status |
|---|---|---|---|---|
| U1 | String-ID cards unclickable: nested quotes break onclick (`index.html:740-751`) | P0/Certain on real leads/core workflow dead | data-id + delegation; DOM test UUID/demo IDs phone+laptop | OPEN |
| U2 | Hosted dashboard cannot connect hosted API (localhost-only param, docs say https) | P0/Certain/sample mode instead of real | Same-origin /api proxy or allowlisted origin; staging E2E | OPEN |
| U3 | Public dashboard/admin present sample/local as live; no auth gate | P0/High/fake customers acted on | Server auth; status from health APIs; unauth=login test | OPEN |
| U4 | Shared demo store public PII (=F-03/V11) | P0/Certain when store on | Auth GET, signed submit token | OPEN |
| U5 | "Request received" shown on failure/offline/invalid phone (`demo.js:349-376`) | P0/High/lost request believed saved | Received only on confirmed save; fault-injection tests | OPEN |
| U6 | Admin local-only: settings/people/reports in localStorage, hard-coded zeros | P0/Certain/no business control | Server tenant settings/users/reports + audit; cross-device E2E | OPEN |
| U7 | No polling/realtime/offline: new urgent lead invisible until reload, stale looks current | P0/Certain | Poll/SSE + stale banner; insert-while-open SLA test | OPEN |
| U8 | Deploy not reproducible from Git (=F-19) | P0/Certain | Immutable SHA deploy + smoke | OPEN |
| U9 | Hosted-demo unsigned webhooks (=F-01) | P0/Med | Fail-closed hosted | OPEN |
| U10 | Technician workflow incomplete: assign/follow-up/outcomes/booking controls missing | P1/Certain/work back to memory | Plain assign/callback/outcome/booking; full journey test | OPEN |
| U11 | Call marks CONTACTED before tel:; WhatsApp toast without popup/consent check; recipient-less forward PII risk | P1/High/false progress | Attempted≠contacted, verify window.open, consent gate, team number | OPEN |
| U12 | Insurance quote requires price; edit sheet missing vehicle/VIN/insurer/timing/consent | P1/High | Insurance next-step separate; all fields editable+audited | OPEN |
| U13 | Dashboard mapping drops night/timing/insurer/consent; device TZ; 100-lead silent truncation | P1/High | Map all fields, Toronto TZ, server pagination/search | OPEN |
| U14 | Monitoring shallow: /health always 200, 500 unlogged, outbox errors swallowed, no alerts | P1/Certain first outage | Readiness, structured logs, queue/cost/provider alerts; drill | OPEN |
| U15 | Outbox stall/duplicate, dead-letter no operator path (=F-16) | P1/Med | Claim/lease, idempotency, requeue UI | OPEN |
| U16 | Provider-outage fallback incomplete; notifyTeam no-op; CDN SDK unpinned no SRI | P1/High | Carrier fallback to shop, heartbeat, pinned SDK; game-day per provider | OPEN |
| U17 | Deployment: no headers/env separation; DATABASE_URL belief trap; SQLite volume | P1/Certain | Env matrix, headers, real PG, restore/rollback proof | OPEN |
| U18 | CI misses deployed surface (=F-20) | P1/Certain | Full npm test + Playwright + axe + Docker + secret scan | OPEN |
| U19 | A11y: clickable divs, dialog/focus/live-region gaps, unlabelled login | P2/High | Semantic controls, focus trap; keyboard/SR/360px tests | OPEN |
| U20 | Docs/checklist stale contradictory (token-in-URL taught, built vs absent unclear) | P2/Certain/wrong operator steps | One dated status source Built/Proven/Live | OPEN |
| U21 | No runbook: on-call, rollback, backup, secrets, costs, incident comms | P2→P1 pilot | Runbook + timed drills before real number | OPEN |

## 1D. Test matrix (expected vs actual — never fabricated)

| Layer | Test | Expected | Actual 2026-12-13 | Status |
|---|---|---|---|---|
| Unit | Node suites | All pass | 83/83 pass | PASS-local |
| E2E local | Call→lead→dashboard→quote→book | 15/15 | 15/15 | PASS-local |
| Voice guards | Python guards+QA | All pass | 15+19 pass | PASS-local |
| Negative | Paraphrase promise corpus 500 | 0 allowed | Probe bypasses ALLOWED (V2) | FAIL |
| Security | Unauth demo GET, unsigned webhook hosted, ghost session | 401/503 | PII returned, 200 TwiML, 200 leads | FAIL |
| Integration | Hosted PG + RLS cross-tenant | Denied | Never applied | BLOCKED (no hosted PG) |
| Real telephone | Voicemail/busy/off/forward, ring timing, transfer, DTMF | Matrix pass | No carrier/number | BLOCKED (client carrier/payment) |
| Voice live | Latency p50≤1.5s p95≤2.5s, barge-in ≤400ms, 911 first | Gates met | Synthetic 2.19/1.42s only; founder feel rejected | BLOCKED/FAIL |
| Load | Concurrent calls, 10k leads, outbox concurrency | Measured p95, no dup | Not run; races reproduced in code probes | NOT TESTED |
| Technician UAT | Real technician phone journey | Task success | No real user | BLOCKED |
| Smoke prod | Deployed SHA journey | Pass | Deploy SHA unrecorded | NOT TESTED |
| 360 gate | 120 scenarios ×3 | Pass | 0 run | BLOCKED |

---

# DEPT 2 — Financial loss, hidden costs, config layers, improvement

## 2A. Financial loss register FL01–FL40 (scenario → control today → missing)

FL01 demo abuse AI minutes (per-instance caps → shared/provider cap);
FL02 webhook toll fraud (signature prod-only → fail-closed);
FL03 long/looping calls no duration cap; FL04 duplicate quote emails
price dispute; FL05 lost lead drop-before-save; FL06 poison outbox
alerts stop; FL07 invisible leads >200; FL08 demo eviction spam;
FL09 double-booking/phantom job; FL10 free-tier exhaustion surprise;
FL11 data-loss redeploy SQLite; FL12 wrong-person quote privacy claim;
FL13 hidden PG/hosting cost (old D1 estimate invalid); FL14 Canada
number/carrier on client ID; FL15 per-minute STT/LLM/TTS unmeasured;
FL16 WhatsApp API/template cost later; FL17 spam/robocall AI minutes;
FL18 silent agent ≥10s counted success, no lead; FL19 voicemail race
lost night leads; FL20 price/insurance promise honoured at loss;
FL21 warranty promise invented; FL22 same-day promise overtime/refund;
FL23 wrong glass ordered (VIN/features lost) restock; FL24 ADAS missed
rework/liability; FL25 callback SLA breach churn; FL26 duplicate
technician dispatch; FL27 insurance claim mishandled denial;
FL28 recording/privacy complaint PIPEDA; FL29 CASL message penalty;
FL30 cross-tenant leak client loss; FL31 secret leak provider abuse;
FL32 provider outage no fallback lost day; FL33 model/voice env swap
silent quality drop; FL34 prompt bloat token cost every turn;
FL35 retry storms provider charges; FL36 refund/chargeback no records;
FL37 tax/HST quote errors (price manual — control: technician-only);
FL38 currency USD/CAD cost misquote to client; FL39 founder card/KYC
exposure (control: LOCKED none, client-paid); FL40 support burden
non-technical staff (control: simple UI; missing training/runbook).

Financial controls required: provider budget caps + 70/90% alerts,
kill switch, per-call duration/cost ceiling, shared rate store,
carrier spend cap, measured unit-cost sheet on real calls BEFORE
client pricing, charges decision still founder-open.

## 2B. Config layers — Vapi mapped to LiveKit (Vapi NOT in use)

Managed layers vs here: assistant prompt (bloated/contaminated V8),
model temp/tokens unpinned, transcriber no keyterms/denoise, voice
speed unwired, turn-taking unmeasured + silent SDK fallback, tools
only save_lead, knowledge = whole MD in prompt, call control missing,
structured extraction absent, recording provider retention unknown,
telephony unproven (Twilio TwiML vs LiveKit SIP unreconciled — pick
one production stack), evals/versioning absent, cost caps demo-only.
Loophole: config changes behaviour with no diff/test/alert — version
+ hash config like code.

## 2C. Continuous improvement (human approval, NO autonomous learning)

Paper rule exists; pipeline NOT implemented. Required: capture
versions/guard-blocks/tool-calls/outcome/latency (minimised) →
triage queue (blocks, critical, transfer, save-fail, correction,
hang-up) + technician "AI got this wrong" → human labels (LLM may
suggest only) → proposed diff linked to failing cases → offline
golden corpus gate → shadow scoring → canary test-number→after-hours
→daytime → named human approval (founder brain, client facts) →
monitor + one-command rollback. No fine-tuning on call data, no
self-editing prompt, no auto-deploy — ever.

## 2D. Intelligence present vs missing

Present local: urgency, partial missing-fields, dedupe, status
machine, quote template, outbox backoff, permissions. Missing ranked:
capture state machine (known/asked/confirmed — root fix for memory/
name), deterministic extractors/validators + VIN decode mismatch,
intent/spam classifier enforced, repeat-caller privacy-gated,
language-need detection, confidence spelling loop, callback SLA
wording by code, merge/follow-up intelligence, guard analytics,
cost/abuse intelligence. Do not claim "AI Brain" beyond prompt+regex.

---

# DEPT 3 — Revenue, CX, workspace, BI, perspectives, outcomes

- **Revenue recovery:** missed-call capture is the product; today
  drop-before-save (F-09), voicemail race (V10), invisible/stale
  dashboard (U7/U13), false received (U5) each leak recoverable jobs.
  Measure: calls captured %, lead→quote %, quote→book %, callback
  minutes, after-hours recovery count. No baseline yet — do not quote.
- **CX:** calm sweet female Canada-understandable voice, memory,
  spelling confirm, one question, read-back — founder test FAILED
  feel/name; gate remains founder ear. Text fallback if mic denied
  missing; AODA/a11y U19.
- **Technician workspace:** pipeline/next-step/search present;
  assign/follow-up/outcome/booking, realtime, clickable real cards
  missing (U1/U7/U10) — workspace not yet operable on real data.
- **Owner BI:** reports local counts; admin zeros hard-coded (U6);
  price-promise metric can lie (V21); no cost/call, conversion,
  SLA, urgency-mix dashboards.
- **Financial protection:** Dept 2 controls; super-admin separation:
  founder/agency super-admin ≠ client owner ≠ technician ≠ AI role;
  today admin unauthenticated public (U3), AI role widenable (F-08).
- **Safe learning:** Dept 2C only.
- **Voice infra:** one production stack decision, pinned models/SDK,
  instrumentation, fallback numbers, spam control.
- **Multi-tenant readiness:** schema RLS design only; tenant hardcoded
  in places, slug vs uuid drift (F-17) — NOT multi-tenant ready.
- **5 perspectives:** Customer (trapped/no transfer, misheard name);
  Technician (unclickable/stale cards); Owner (fake-live admin, zero
  BI); Agency/founder (spend faucet, drift, no runbook); Attacker/
  competitor (public PII, unsigned webhook, prompt leak, demo abuse).
- **Development rules:** audit-first, small reviewable changes,
  regression after material change, no mock-as-real, no prod deploy
  without approval, Guardian/Devil can block, worth gate.
- **Measurable outcome gates:** capture ≥99.5% leads persisted,
  duplicate 0, promise violations 0/500 corpus, 911 100%, phone/
  email ≥99% post-readback, VIN ≥95% + wrong 100% flagged, alert
  ≤60s, latency p50≤1.5/p95≤2.5, barge-in ≤400ms ≥95%, cross-tenant
  0, restore+rollback drilled, 360-call gate. None proven live yet.

---

# COMBINED — deduplicated, prioritised fix order

Duplicates merged: demo PII (F-03=V11=U4), spend faucet (F-04=V20),
unsigned webhook (F-01=U9), deploy reproducibility (F-19=U8),
CI weakness (F-20=U18), outbox (F-16=U15), drop-save (F-09=V6).

**P0 fix order (apply in order, regression each):**
1. Fail-closed webhooks + auth demo-leads GET + shared spend caps/kill switch.
2. Clickable real cards (U1) + hosted dashboard↔API path (U2) + auth dashboard/admin, honest live wording (U3/U6).
3. Single deployed agent version + compiled slim prompt (V1/V8).
4. Deterministic 911, transfer/DTMF/silence/max, partial-save+upsert, bad-field quarantine (V3/V5/V6/V7).
5. Never-promise semantic gate + paraphrase corpus (V2); consent end-to-end (V14).
6. Voicemail AMD/press-1 + carrier test matrix (V10) — BLOCKED client carrier.
7. Postgres wiring/migrations/RLS proof + backup/restore (F-17/F-18).
8. Reproducible deploy SHA + CI = full test + staging (F-19/F-20).
**P1:** realtime dashboard, technician workflow complete, outbox
claim/dead-letter, monitoring/alerts/runbook, extraction validators,
booking/quote integrity, session revocation, holidays, a11y.
**P2:** docs single-source, guard false positives, scale indexes/
pagination, intelligence features Dept 2D/3.

## Launch blockers / acceptance criteria

Real number only when ALL: P0 1–8 closed with evidence, founder
voice pass, client carrier/shop-phone/voicemail-off/Sunday/alerts
confirmed, Canada number+payment on client ID, hosted PG RLS +
restore drill, 360 gate + latency/barge-in/field-accuracy measured,
monitoring+rollback drilled, privacy/CASL review. Until then:
demo link only, no real-number switch, no production claim.

## Monitoring / incident plan (to implement, U14/U21)

Readiness health (DB/outbox/provider), structured PII-safe logs with
call IDs, alerts: error rate, queue age/FAILED, guard blocks, save
failures, latency, cost 70/90%, provider quota, ANSWERED_UNVERIFIED
spike. Named on-call (founder→client owner escalation), carrier
fallback to shop phone, kill switch for AI/demo, rollback to pinned
version, client incident message template, monthly routing check
call + never-promise probe.

## P0 fix batch applied 2026-12-13 (code, regression green)
1. Webhook fail-closed every non-local mode + full-URL signature; demo
   leads GET masked unauth (full only DEMO_LEADS_READ_TOKEN); token
   shared-store cap + DEMO_VOICE_DISABLED kill switch. Provider-side
   budget cap still BLOCKED (account setting).
2. Cards data-id delegation (string IDs clickable); same-origin hosted
   API allowed, foreign never; demo "received" only on confirmed save.
   Dashboard/admin server auth still BLOCKED hosted backend.
3. Compiled slim prompt (~2.1k chars) + PROMPT_VERSION/hash. Builder
   agent sync still BLOCKED (browser/parent) — single prompt source is
   agent_instructions() in repo.
4. emergency_watcher deterministic; transfer tool honest-unavailable
   (real SIP transfer BLOCKED carrier); save_partial tool; correction
   merge on duplicate; bad VIN/email quarantine.
5. Paraphrase patterns (three-fifty/won't pay a cent/insurer pays/
   consider it booked/lifetime coverage…); message_consent end-to-end
   build_lead→backend→WhatsApp gate. Semantic gate still open.
