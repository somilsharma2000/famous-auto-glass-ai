# Famous Auto Glass — OSS Stack Research (per need)

Date: 2026-12-13. Research only: nothing installed, nothing changed in code.
Scope: dedicated GitHub/OSS check per need — licence + maintenance where
verifiable by web search on this date, otherwise labelled UNVERIFIED.
No stars/dates are quoted unless a search result below showed them.

## Constraints that decide everything (founder-locked)
- Founder: NO card / KYC / money for demo. Demo must run free.
- Client pays later on his own ID/card: Canada number, WhatsApp, paid hosting.
- English only now; Punjabi/Hindi/French/Spanish later, native-tested.
- Provider/stack hidden from client: only branded no-login demo link.
  (Honest limit already in PROJECT-STATUS: devtools can see network calls.)
- AI never promises price / insurance / slot / warranty / arrival.
- Recording OFF by default. No voiceprint biometrics.
- Human-first ~10s in shop hours (Toronto), AI greeting 11–15s acceptable.
- Benchmarks: voice first-audio p50 ≤1.5s, p95 ≤2.5s, barge-in stop ≤400ms,
  lead+alert ≤60s after call, API p95 ≤500ms excl. AI, 360 test calls gate,
  never-promise violations = 0, duplicate leads = 0, unauthorised access = 0.

## Current repo truth (read 2026-12-13, not summaries)
- Frontend: `apps/web/index.html` single-file no-build HTML/CSS/JS (~1075 lines),
  tabs/cards, login session, demo + API mode. Vercel static demo.
- Backend: `apps/api/server.js` zero-dependency Node ≥22 (~758 lines),
  `node:sqlite` local mirror, bearer token → tenant/role, scrypt+HMAC login
  (`auth.js`), custom permissions (`permissions.js`), outbox email worker
  (Resend API, honest skipped_no_keys), wa.me WhatsApp links (no auto-send),
  routing.js Toronto hours + AMD/press-1 logic.
- DB: PostgreSQL FINAL (D1 rejected), `database/schema.sql` 13 tables + RLS
  design, Neon apply script; NOT yet API-connected (no pg driver in code).
- Voice: LiveKit Agents skeleton `apps/voice-agent/agent.py`
  (`livekit-agents[openai,silero]~=1.0`), guards/never-promise/urgency tested,
  turn-handling config (endpointing 0.45–3.0s, interruption 0.35s, preemptive
  generation) NOT live-proven. Offline loop faster-whisper+Piper: first-audio
  2.19s base / 1.42s tiny on clean synthetic only — target NOT met on base.
- Tests: `node --test` + e2e-journey + Python guard/QA regression. No browser
  E2E, no accessibility test, no load test in repo yet.
- Observability: `/health` booleans + audit_log table design. No metrics,
  tracing, error tracker, or uptime monitor wired.
- Prior research: `docs/research-08-requirements-opensource.md` (licence traps,
  Punjabi gap, free-tier traps) — this file updates/extends it, does not
  repeat its costing. Where they conflict, MASTER-SPEC P0 corrections win.

---

## 1. Frontend — no-build vs framework + accessibility

Current: no-build single file. Gap: file growing (dashboard+admin+reports+team
in one HTML), no component reuse, no a11y test, no rendered phone/laptop proof
in repo, inline styles make brand/red-black consistency manual.

| Option | Licence (verified) | Verdict |
|---|---|---|
| Stay no-build vanilla ES modules + split files (no licence) | — | **ADOPT now** |
| Preact + htm (no JSX build, ~5KB gz per search result) | MIT / MIT | WATCH — reserve if admin screens tangle |
| Lit web components | BSD-3-Clause | REJECT for forms (shadow DOM breaks labels/password managers per source) |
| htmx | 0BSD | REJECT here — needs server HTML fragments; API is JSON; CSP eval issues in some features |
| Alpine.js | MIT | REJECT — normal build needs unsafe-eval; CSP build = plain JS with extra steps |
| React/Next/Vue/Svelte full framework | MIT (general, UNVERIFIED per-repo in this pass) | REJECT now — build chain + bundle + ops for 5 tabs; revisit only if multi-shop admin grows |

Why no-build wins here: technician phone-first, 3-second card comprehension,
zero build = zero build breakage on demo day, fastest first paint on cheap
phones, provider hidden easier (no framework fingerprints beyond own code).
Trigger to switch: >~2000 lines in one file, repeated card/form logic 3+ times,
or real-time multi-user editing. Then Preact+htm (still no build) before React.

Accessibility (gap is real, fix is cheap):
- Semantic HTML first: `<button>` not clickable divs, `<label for>`, focus
  visible, tap targets ≥44px, colour contrast ≥4.5:1 (red on white check),
  status never by colour alone (urgent = text + colour, already partly done).
- axe-core (MPL-2.0, verified) via Playwright (Apache-2.0, verified):
  dev-only dependency, does not ship to client, MPL file-level copyleft is
  safe unmodified. Benchmark: 0 critical/serious axe violations on dashboard,
  demo, login at 360px + 1280px; keyboard-only journey passes.
- Ontario AODA/WCAG 2.0 AA is the legal floor for Ontario businesses
  (UNVERIFIED in this pass — confirm in REGULATIONS review); target WCAG 2.2 AA.

Benchmark: LCP ≤2.5s on mid Android/4G, JS ≤100KB gz total, axe 0 serious+.

## 2. Backend / API

Current: zero-dep Node http server. Gap: hand-rolled routing/validation/
rate-limit/CORS; every new endpoint re-implements guards; no OpenAPI contract;
Postgres driver not wired; single-instance outbox timer.

| Option | Licence | Maintenance evidence | Verdict |
|---|---|---|---|
| Stay zero-dep Node | MIT (Node) | — | ADOPT for demo; WATCH debt |
| Fastify | MIT | OpenJS Foundation; v5 line active Nov 2026 per search | **ADOPT at hosted step** |
| Hono | MIT | Active Dec 2026 per search; bus-factor concern in one source | WATCH — best if Workers/edge chosen |
| Express | MIT | v5 active, huge ecosystem, slower cadence | REJECT — no schema validation in core |
| NestJS | MIT | Active | REJECT — structure/DI overkill for 1-shop API |

Why Fastify when hosting: JSON-Schema validation in core = lead payload,
never-promise fields, quote price validated the same way every route;
OpenAPI from same schema; low overhead; Pino logging built-in (MIT, UNVERIFIED
in this pass). Migration cost is contained: routes are few, business logic
already in modules (routing/auth/permissions/whatsapp/outbox).
Honest: framework will not fix latency or telephony; do not migrate before
demo passes — churn risk > benefit today.

Benchmark: API p95 ≤500ms excl. AI hosted; 401/403/cross-tenant-404 = 100%
in suite; webhook signature verify + replay = 0 accepted forgeries.

## 3. Database

Current: Postgres FINAL, schema+RLS designed, SQLite local mirror, Neon free
planned. Gap: not applied/API-connected, no migrations tool, no backup/restore
drill, no connection pooling decision, Canada residency unverified (Neon no
Canada region per PROJECT-STATUS; Supabase ca-central-1 pauses free tier).

| Option | Licence | Verdict |
|---|---|---|
| PostgreSQL | PostgreSQL License (permissive BSD-like, verified) | **ADOPT — already final** |
| node-postgres `pg` | MIT (verified) | ADOPT — smallest driver, raw SQL keeps RLS explicit |
| Drizzle ORM + drizzle-kit | Apache-2.0 / MIT (verified) | WATCH — typed schema+migrations if TS adopted; today JS+raw SQL is less churn |
| Kysely | MIT (verified in search) | WATCH — query builder middle ground |
| Prisma | Apache-2.0 (verified in search) | REJECT now — codegen/engine weight, RLS needs workarounds |
| pg-boss (jobs on Postgres) | MIT (verified) | **ADOPT at hosted step** — replaces single-instance outbox timer, enqueue in same tx as lead, no Redis |
| BullMQ + Redis | MIT + Redis licence (UNVERIFIED here) | REJECT — extra infra for ~100 alerts/mo |
| Cloudflare D1 / SQLite prod | — | REJECT — already founder/audit rejected, no RLS |

Rules that stay regardless of tool: RLS ENABLE+FORCE + `app.tenant_id`,
composite tenant FKs, idempotency unique `(tenant_id, provider_call_id)`,
`price_promised_by_ai` CHECK=false, recording_url NULL default, UTC stored /
Toronto displayed, partial lead saved early.
Benchmark: lead persistence ≥99.5% hosted, duplicate=0, restore drill succeeds
timed, migration up/down tested on staging copy before prod.

## 4. Voice agent — framework, STT, TTS, LLM, VAD/barge-in, turn detection

Current: LiveKit Agents skeleton + Silero extra; STT/LLM/TTS not plugged live;
builder agent runs public demo (repo agent ≠ demo agent — VOICE-TUNING.md).

### 4a Framework
| Option | Licence | Verdict |
|---|---|---|
| LiveKit Agents + LiveKit server/SIP | Apache-2.0 framework/server/SIP (verified); turn-detector MODELS = LiveKit Model License, use only with LiveKit Agents (verified) | **ADOPT — founder final** |
| Pipecat + Smart Turn | BSD-2-Clause framework + Smart Turn BSD-2 (verified) | WATCH — fallback if Twilio-WS route or licence-clean turn model required |
| TEN Framework | Apache + extra anti-compete conditions (prior research) | REJECT |
| Vocode | dead since 2024 (prior research, UNVERIFIED this pass) | REJECT |
| Managed Vapi/ElevenLabs | proprietary | REJECT as primary — founder OSS final; revisit only on measured real-call failure |

Licence trap to write down: LiveKit framework Apache ≠ turn model Apache.
Using LiveKit turn detector inside LiveKit Agents is its intended use;
extracting it elsewhere is not. If that ever blocks a client/legal review,
Smart Turn v3 (BSD-2, ~8MB int8, 23 languages, <100ms CPU per sources) via
Pipecat is the clean-licence alternative — but mixing Smart Turn into LiveKit
is custom work, UNVERIFIED effort.

### 4b VAD / barge-in / turn detection
- Silero VAD: MIT code+weights (verified; one README badge inconsistency
  noted in source, LICENSE says MIT). ADOPT — already in requirements.
- Endpointing: dynamic 0.45–3.0s in repo; phone/VIN dictation needs the long
  tail, normal turns need short. Benchmark: false cut-off ≤2% of turns in
  360-call gate; barge-in stop ≤400ms in ≥95% interruptions; backchannel
  (mm-hmm) must NOT stop agent or count as yes — test explicitly.
- Preemptive generation ON (repo config) — biggest perceived-latency win,
  but must not speak a promise before guard runs: guard applies to spoken
  output (sentence-buffered tts_node per PROJECT-STATUS), keep that order.

### 4c STT (English now)
| Option | Licence | Verdict |
|---|---|---|
| faster-whisper (CTranslate2) | MIT code, Whisper weights MIT (verified) | ADOPT offline/fallback; batch nature hurts streaming latency |
| whisper.cpp | MIT (verified in search) | WATCH — CPU/edge, streaming examples exist (UNVERIFIED quality) |
| NVIDIA Parakeet TDT | CC-BY-4.0 weights (verified in search) | WATCH — attribution required, en/fr/es, no Punjabi/Hindi per prior research |
| Paid streaming STT via LiveKit plugin (Deepgram etc.) | proprietary API | ADOPT for live demo if free credits/no-card allow; client-paid in prod. Framework free ≠ call free |
| Vosk | Apache-2.0 (prior research) | REJECT — WER too high for VIN/names |

Gap: no streaming STT proven; clean-synthetic word-perfect ≠ Toronto accents,
Bluetooth, shop noise, VIN letters. Benchmark: field accuracy 100% on
controlled cases (name/phone/VIN read-back), WER measured on recorded test
set (with consent, test calls only), STT final ≤300ms after speech end p50.

### 4d TTS (female, English now)
| Option | Licence | Verdict |
|---|---|---|
| Kokoro-82M `af_heart` | Apache-2.0 code+weights (verified); per-voice files re-check before ship | **ADOPT OSS default** — CPU, sentence-chunk streaming |
| Piper (piper1-gpl) | GPL-3.0-or-later engine + per-voice terms (verified) | WATCH/REJECT for distribution — self-hosted SaaS use is lower risk, but GPL + voice licences + robotic feel (founder feedback) make it fallback only, run as separate process if used |
| Chatterbox | MIT (search sources; prior research says retired Aug 2026 — UNVERIFIED conflict) | WATCH — verify maintenance before any use |
| Qwen3-TTS 0.6B/1.7B | Apache-2.0 (verified in search, Jan 2026 release) | WATCH — 97ms first-packet is vendor claim, needs GPU/FlashAttention; no Punjabi/Hindi in 10 languages listed; voice-clone consent risk |
| XTTS-v2 / F5-TTS weights | non-commercial (prior research) | REJECT for paying client |
| Paid TTS via plugin | proprietary | ADOPT for demo quality if free/no-card; founder ear decides |

Founder already judged current demo voice robotic. Prompt tuning ≠ voice
model. A/B Kokoro vs paid female voice on same script, founder mic test is
the gate — no client message before pass (already locked).

### 4e LLM brain
- Current: rules/behaviour/knowledge/dialogue markdown + guards; LLM not
  plugged live. `livekit-agents[openai]` implies OpenAI plugin path.
- Small API LLM (GPT-4o-mini / Gemini Flash-Lite class, prior research):
  ADOPT — ~fractions of cent/call estimate, fastest first token, no GPU ops.
  Provider hidden from client; PII: send only needed fields, no VIN unless
  needed for read-back, DPA/subprocessor check before prod (PIPEDA).
- Self-host Qwen3 small (Apache-2.0 per prior research; Qwen3-TTS Apache
  verified, Qwen3 LLM licence UNVERIFIED this pass): REJECT at 300 AI-min/mo —
  GPU always-on costs 100× API (prior research estimate), latency worse on CPU.
- Deterministic first: routing, urgency, never-promise guard, state machine
  in code — LLM only talks + extracts. Guard after LLM, before TTS, always.
Benchmark: LLM first token ≤350ms p50 (budget in VOICE-TUNING), reply ≤2
sentences/~25 words, never-promise 0/360, extraction JSON valid ≥99% with
repair/fallback to partial lead.

## 5. Telephony / SIP

Current: no number, no trunk. Telnyx Trial blocked (Canada $1+$1/mo shown,
India-only trial, founder no card/KYC). Routing logic Twilio-shaped + Telnyx
plan in docs — decision must be made once, on client-paid account.

| Option | Licence / type | Verdict |
|---|---|---|
| LiveKit SIP + Telnyx/Twilio/VoIP.ms trunk (client-paid) | LiveKit SIP Apache-2.0 (verified); carrier proprietary | **ADOPT prod path** |
| LiveKit Cloud free Build + free US number + browser demo | proprietary free tier, no card (PROJECT-STATUS) | ADOPT demo path — rehearse same day, cold-start risk |
| FreeSWITCH self-host | MPL-1.1 (verified; some listings say MPL-2.0 — check repo before use) | REJECT now — ops/NAT/toll-fraud/SPOF to save <$5/mo |
| Asterisk self-host | GPL-2.0 (verified) | REJECT now — same ops, GPL distribution care |
| Kamailio/OpenSIPS | GPL (verified in search) | REJECT — carrier-scale SIP proxy, wrong size |

Non-negotiables: telephony-first human ring (never answer into AI room then
dial human), voicemail OFF on shop phone (voicemail race = lead death),
AMD machine ≠ human, press-1 screening optional, test number before real
number, porting only after proof, fallback sorry-message only promises
callback if lead saved. Benchmark: routing 100% controlled tests incl.
DST boundaries, greeting 11–15s measured on real carrier, transfer outcome
recorded truthfully (failed ≠ success).

## 6. Latency optimization (the make-or-break)

Budget (VOICE-TUNING): network ~80 + endpointing ~200 + STT final ~100 +
LLM first token ~350 + TTS first audio ~120 ≈ 850ms ideal; benchmark gate
p50 ≤1.5s / p95 ≤2.5s first-audio, barge-in ≤400ms.
Current evidence: 2.19s base / 1.42s tiny, clean synthetic — NOT met/proven.

Levers in impact order:
1. Streaming everywhere: STT partials → preemptive LLM → sentence-chunk TTS.
   Batch faster-whisper+Piper loop (2.80s) can never meet gate — reject batch
   for live path, keep for offline tests.
2. Short first sentence / rotating ack spoken while LLM thinks (repo has
   SHORT_ACKS) — but ack must not mask a promise or fake understanding.
3. Endpointing tuning per context: short for yes/no, long for phone/VIN.
4. Small fast LLM + short replies + relevant knowledge only (21k brain chars
   — trim per-turn context; prompt size = first-token delay + cost).
5. Region: agent/STT/TTS/LLM as close to Toronto as free tier allows;
   measure from Toronto, not from India. Founder test from India adds RTT —
   label it, don't tune to it alone.
6. Warm workers: free-tier cold start 10–20s risk (PROJECT-STATUS) kills
   demo; keep-alive/rehearsal, paid always-on in prod (client pays).
7. Per-turn timing logs: speech_end → STT final → LLM first token → TTS
   first audio → caller hears; p50/p95 over 100+ turns. No log = no claim.
Reject: self-host GPU to "save money", bigger LLM for smarter replies,
recording/transcript extras in hot path.

## 7. WhatsApp / email alerts

Current: wa.me one-click links (technician taps Send — honest "link ready",
never "sent"), Resend email outbox with backoff/dead-letter logic, no keys =
nothing sent. Gap: no auto WhatsApp, no delivery proof, scheduler single-instance.

| Option | Licence | Verdict |
|---|---|---|
| wa.me links (current) | — | ADOPT demo — zero cost, zero ban risk |
| Meta WhatsApp Cloud API + utility template (client WABA + payment) | proprietary | **ADOPT prod** — only safe auto-send |
| Baileys / whatsapp-web.js / WAHA / Evolution Baileys-mode | MIT / Apache-2.0 / Apache-2.0 / Apache+extra conditions (verified) | **REJECT for client number** — unofficial, breaks WhatsApp ToS, ban loses customer's known number; code licence clean ≠ channel allowed |
| Evolution API in Cloud-API mode | Apache+brand/usage conditions (verified) | WATCH — extra conditions + another server; direct Meta API is simpler |
| Resend free email (current) | proprietary | ADOPT demo/prod small — 3k/mo free per prior research, verify live |
| Nodemailer + SMTP | MIT-0 (verified) | WATCH — fallback if Resend blocked; deliverability becomes ours |
| Postal self-host mail | MIT (verified) | REJECT now — mail ops/IP reputation for ~100 alerts/mo is negative value |
| Mailpit (test sink) | MIT (search) | ADOPT dev/CI only |

Rules: no VIN in WhatsApp/email alert (summary + secure link; team wa.me
summary currently masks VIN to last-4 — keep), urgent immediate + repeat,
night normal → morning list, failed notification recorded + retried (pg-boss).
Benchmark: lead+alert ≤60s p95, failed alerts 100% recorded, 0 VIN leaks.

## 8. Auth / RBAC

Current: hand-rolled scrypt + HMAC session, bearer tokens per tenant/role,
owner/manager/technician + per-user permission overrides, rate-limited login.
Gap: no password reset, no 2FA/passkey, no session revocation list, users in
env JSON not DB, no audit of login failures beyond logs (UNVERIFIED).

| Option | Licence | Verdict |
|---|---|---|
| Keep hand-rolled (current) | — | ADOPT demo — small surface, tested; document limits |
| Better Auth | MIT (verified); absorbed Auth.js; Vercel-acquired Jul 2026 per sources; critical advisories in 2026 per one source — pin + watch | WATCH/ADOPT at hosted multi-user step if TS/framework move happens |
| Keycloak | Apache-2.0 (verified), CNCF incubating | REJECT now — Java IAM server for 3 roles is ops overkill; revisit for enterprise SSO/SAML demand |
| Lucia / Auth.js | MIT but deprecated/absorbed (verified) | REJECT — do not start on deprecated auth |
| Supabase Auth | Apache-2.0 (search) | WATCH only if Supabase chosen for DB+Canada region; coupling cost |
| Cloudflare Access | proprietary, ≤50 users free (prior research) | WATCH — gates entry, in-app RBAC still required; cliff at 51 users |

RBAC truth: roles + custom permissions enforced server-side (repo does),
tenant isolation in DB RLS + app filter, AI role can only POST leads, quote
send = human-approved only, approved_by from auth identity never payload.
Benchmark: unauthorised/cross-tenant = 0 in suite, login rate-limit tested,
session expiry 12h (current) reviewed for shop use.

## 9. Observability

Current: /health booleans, audit_log design, structured-log intention.
Gap: no error tracking, metrics, tracing, uptime alert, cost/usage alert,
per-turn latency dashboard. Demo can die silently (free-tier pause/cold start).

| Option | Licence | Verdict |
|---|---|---|
| Structured JSON logs + /health + audit_log (current direction) | — | ADOPT base — PII-scrubbed, no VIN/phone in plain logs |
| Uptime Kuma | MIT (verified) | ADOPT hosted step — one container, checks dashboard/API/agent health, alerts email/WhatsApp(webhook) |
| OpenTelemetry SDK/Collector | Apache-2.0 (verified) | WATCH — instrument API+agent when hosted; vendor-neutral, export later |
| Sentry cloud free | proprietary SaaS; self-host FSL-1.1→Apache after 2y, NOT OSI (verified) | WATCH cloud only; REJECT self-host (heavy, FSL) |
| GlitchTip (Sentry-API compatible) | MIT (search) | WATCH — lighter self-host error tracking if needed |
| Grafana + Prometheus + Loki | AGPL-3.0 / Apache-2.0 / AGPL-3.0 (verified) | REJECT now — dashboard empire for 1 shop; AGPL care if modified+served |
| SigNoz / OpenObserve | open-core / AGPL (verified in search) | REJECT now — ClickHouse-class weight |

Minimum prod set: uptime check 1-min + alert, error log with alert on
5xx/webhook failure/outbox dead-letter, daily counts (calls/leads/alerts
failed/cost per enquiry) from Postgres, latency p50/p95 per week.
Benchmark: downtime detected ≤2min, failed alert visible same day,
cost alert before free-tier cap, 0 PII in logs (grep test in CI).

## 10. Testing

Current: node:test unit/integration, e2e-journey script, Python guard+QA
regression, routing boundary tests. Strong on never-promise/urgency.
Gap: no browser E2E/rendered proof, no a11y, no load, no voice-call harness,
360-call gate not run, CI reportedly syntax+tests (verify workflow file).

| Option | Licence | Verdict |
|---|---|---|
| node:test + Python unittest (current) | MIT/PSF | ADOPT — zero-dep, keep |
| Playwright | Apache-2.0 (verified) | **ADOPT** — dashboard/demo/login journeys, phone+laptop screenshots, trace on failure |
| axe-core via @axe-core/playwright | MPL-2.0 (verified) | **ADOPT** with Playwright (see §1) |
| Vitest | MIT (search) | REJECT now — only if Vite/TS frontend adopted |
| k6 | AGPL-3.0 (verified) | WATCH — unmodified CLI in CI for API load; do not embed/modify-serve without licence review |
| Pipecat eval / voice test harness | BSD-2 family (search, UNVERIFIED detail) | WATCH — scripted audio-in/assert-transcript for 360 gate automation |
| Manual founder/client test calls | — | ADOPT — irreplaceable for voice feel; scripted 3-line + interrupt + silence test (VOICE-TUNING) |

360 gate design: 120 scenarios ×3 (accents/noise/Bluetooth, price-pressure,
insurance trap, interruption, urgent/911, wrong VIN/email, hang-up partial
lead, voicemail race, after-hours). Automate what's automatable (guard,
extraction, routing, lead saved), human-listen a sample every release.
Benchmarks: never-promise 0, emergency instruction 100%, duplicate 0,
lead saved 100% controlled, barge-in ≤400ms ≥95%, latency p50/p95 above.

---

## Decision summary (adopt / watch / reject)
- ADOPT now (demo, $0): no-build frontend, zero-dep Node, Postgres design +
  pg + pg-boss at hosting, LiveKit Agents+Silero, Kokoro OSS TTS default,
  small API LLM, wa.me + Resend, hand-rolled auth, logs+/health, node:test.
- ADOPT next (hosted/client-paid): Fastify, Meta WhatsApp Cloud API,
  Telnyx/Twilio Canada number via LiveKit SIP, Uptime Kuma, Playwright+axe.
- WATCH: Preact+htm, Hono, Drizzle/Kysely, Pipecat+Smart Turn, Parakeet,
  Chatterbox/Qwen3-TTS, Better Auth, OpenTelemetry, GlitchTip, k6.
- REJECT: full frontend framework now, D1, Prisma now, BullMQ/Redis,
  TEN/Vocode, XTTS/F5 weights, Piper as primary, self-host LLM/GPU,
  FreeSWITCH/Asterisk/Kamailio now, unofficial WhatsApp libs on client
  number, Postal, Keycloak/Lucia/Auth.js, Grafana/Sentry-self-host now.

## Honest unknowns (verify before quoting client)
- LiveKit free number claim from India account, cold-start, inference credit
  real minutes. STT/TTS/LLM plugin free tiers + Canada data residency/DPA.
- Telnyx vs Twilio vs VoIP.ms Canada rate/porting/voicemail behaviour live.
- Kokoro per-voice licence files; Chatterbox maintenance status conflict.
- Neon vs Supabase Canada residency + pause behaviour on demo day.
- AODA/WCAG legal floor, PIPEDA notice, recording consent — legal review.
- All latency/quality numbers until measured on real Toronto calls.

## Sources (found by search 2026-12-13; repo files cited inline)
- LiveKit Agents licence + turn model licence: https://github.com/livekit/agents
- Pipecat/Silero/Smart Turn licences: https://www.aivoicebase.com/blog/open-source-models-for-voice-agents · https://sheerbit.com/pipecat-vs-livekit-agents/
- faster-whisper/Kokoro/Piper licences: https://freeaidir.top/guides/local-speech-tts/ · https://github.com/legionforge/convobox/blob/HEAD/DEPENDENCY_LICENSE_AUDIT.md
- Qwen3-TTS Apache + vendor latency claim: https://ai-opensource.com/models/qwen3-tts/
- Telephony licences: https://cloud2voice.com/blog/open-source-voip-software · https://www.infrastructures.ai/blog/ai-receptionist-open-source
- Node frameworks: https://www.digitalapi.ai/blogs/best-nodejs-api-frameworks
- Postgres/pg/Drizzle/pg-boss licences: https://www.yratech.com/open-source · https://www.prisma.io/dataguide/database-tools/top-nodejs-orms-query-builders-and-database-libraries.md
- Auth licences/deprecations: https://startwithidentity.com/articles/keycloak-alternatives/ · https://www.noorix.com.au/blog/self-hosted-nodejs-authentication-comparison-2026/
- WhatsApp unofficial risk: https://wa.genuka.com/en/docs/compare/unofficial-whatsapp-apis · https://www.swarmhit.com/blog/unofficial-whatsapp-api
- Email licences: https://nodemailer.com/license · https://www.opensourcedrop.com/explore/email
- Observability licences: https://www.observeone.com/blog/open-source-monitoring-tools-github-stars · https://findoss.dev/en/categories/monitoring
- Frontend no-build licences: https://findoss.dev/en/categories/ui · https://dwhagar.github.io/spakr/research/web-layer.html
- Playwright/axe licences: https://www.abilityowl.dev/blog/accessibility-checks-in-development · https://studylistsvault.com/QA-OpenSourceTesting
- Prior local research: docs/research-08-requirements-opensource.md, docs/VOICE-TUNING.md, docs/PROJECT-STATUS.md, docs/BACKEND.md, apps/voice-agent/PIPELINE.md

## Talk reliability addendum (2026-12-13)
Founder: Talk button spun forever, no voice. Root cause in our page, not framework:
room.connect / mic / library load had NO timeout; agent-wait only warned.
Fixed: parallel token+library, preload, 10-15s step timeouts, 20s agent-join
auto-reset with Try again. Framework switch NOT justified yet.
Alternative if LiveKit path keeps failing measured tests: Pipecat
(github.com/pipecat-ai/pipecat, BSD-2-Clause verified 2026-12-13, Daily/community,
transport-agnostic incl. LiveKit/WebSocket/SIP) vs LiveKit Agents (Apache-2.0).
Switch trigger: repeated agent-join failures on founder retest after timeout fix.
