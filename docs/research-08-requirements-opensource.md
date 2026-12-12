# Famous Auto Glass — Requirements + Open-Source / Hybrid Architecture Decision Report

> **CORRECTION HEADER (P0 audit sync, 2026-12-13) — read first, body below is
> historical research and contains superseded statements:**
> - **PostgreSQL is FINAL authoritative database. D1 recommendation REJECTED**
>   (multi-tenant SaaS, RLS, relations/reporting). No second primary DB.
> - GitHub repo EXISTS and is public: https://github.com/somilsharma2000/famous-auto-glass-ai
>   (body says "not created" — outdated).
> - Backend EXISTS locally: atomic transaction, webhook ledger, outbox,
>   tenant isolation, roles. Tests: backend 10/10, P0 audit 6/6, E2E 15/15,
>   routing 7/7 (incl. 9/9 timing), voice guards 8/8. NOT hosted.
> - Dashboard API-wired locally; LiveKit agent skeleton built (not live).
> - **US$34–55/mo estimate assumed D1 — recalc with managed Postgres.
>   Not a fixed client price.**

**Date:** 2026-12-13 · **Status: RESEARCH ONLY — no code changed, nothing deployed/purchased. Implementation needs founder approval after this report.**
**Workload basis:** 1 shop, Toronto/GTA, 100 calls/mo, ~300 AI minutes/mo, human-first 10s (Mon–Sat 8 AM–10 PM, Sun 10 AM–4 PM Toronto), English female demo first, Punjabi/Hindi/French/Spanish auto-detect later, recording OFF by default.
**Labels:** VERIFIED = checked in official docs/repo/pricing or live system · RECOMMENDED = judgement from evidence · ASSUMPTION = stated guess, test will confirm · BLOCKED = waiting on founder/client/provider.
**Money:** USD unless CAD shown. FX US$1 = C$1.438 (from research/06, 2026-12-12 — recheck before quoting). Estimates labelled; unverified prices marked.

---

## 0. Mistakes / failure modes FIRST (what will actually break this)

1. **Voicemail race** — shop phone voicemail answers inside 10s → AI never gets call, lead dies in personal voicemail. Biggest real-world failure. Mitigate: voicemail off / softphone / press-1 whisper; test on real phone. [VERIFIED risk, research/02]
2. **"Open source = free" trap** — framework is $0, but STT/LLM/TTS/telephony/hosting/ops still bill. Self-host GPU LLM ≈ US$504–650/mo always-on vs API LLM ≈ US$0.002/call (estimate, §7). At 300 AI min/mo, self-hosting models loses money.
3. **Punjabi is NOT solved in open source.** Stock Whisper Punjabi WER 82–108% in independent tests (unusable); Piper/Kokoro/XTTS/Chatterbox have NO Punjabi TTS. Anyone promising OSS Punjabi today is guessing. Paid API or Indic models (IndicWhisper/IndicConformer STT, Indic-Parler TTS) must be native-speaker tested.
4. **Licence traps** — XTTS-v2 weights non-commercial (Coqui dead, can't buy licence), F5-TTS weights CC-BY-NC, old Ministral 8B research-only, Piper per-voice licences + GPL fork, TEN framework anti-compete conditions, Sentry self-host is FSL not OSI. Using these for a paying client = legal risk.
5. **Free-tier traps** — Supabase Free pauses after 1 week inactivity (demo dead on demo day), Vercel Hobby is non-commercial only, Twilio trial only calls verified numbers in signup country (India→Canada demo likely blocked), ElevenLabs free = 15 min/mo, Vapi free number is US-only. Free ≠ production.
6. **Cloudflare Workers free 10ms CPU/invocation** — webhook signature check + JSON + DB logic can exceed it and fail silently at the worst moment. The $5/mo Paid plan removes this whole failure class.
7. **Single VPS = single point of failure** — self-hosted LiveKit/FreeSWITCH/Asterisk: UDP/NAT misconfig = silent calls, SIP credential theft = toll fraud, cert expiry, no HA. Saving vs managed at this volume is a few dollars; ops burden is real.
8. **Human-first timing is approximate** — Twilio `<Dial>` adds ~5s buffer (set timeout=5 for ~10s ring, tune live); PSTN paging adds 2–6s. Promise "AI greeting ~11–15s", never exact 11.0s. [VERIFIED, research/02]
9. **Double-leg billing** — ringing shop = second outbound leg; if human talks through system both legs bill. Verify billing rounding in live test.
10. **AI promise hallucination** — price/insurance/slot promises; controlled by prompt rules + never-promise tests = 0 violations gate.
11. **Canada data residency** — D1/Supabase/ElevenLabs/Vapi residency Canada-pinning NOT verified; PIPEDA cross-border processing needs DPA + privacy notice check before launch. [BLOCKED — legal/provider confirmation]
12. **WhatsApp alert path** — needs WABA + approved utility template + payment method; without them alerts break. Email is the safe demo alert.

---

## 1. Existing system assessment [VERIFIED 2026-12-13]

| Piece | State |
|---|---|
| Technician demo screen | LIVE https://famous-auto-glass-ai.vercel.app (Vercel Hobby, sample data labelled demo, no backend) |
| Agent prompt, routing.js, lead schema, test scenarios, English demo pack | Local in `build/`; routing time tests 9/9 pass; NOT run on real call |
| Backend / database / auth | Does not exist yet |
| GitHub repo | NOT created — create_repository 403, App installation incomplete [BLOCKED on founder "All repositories" tap] |
| ElevenLabs account | Exists on founder email; password login failed; Google sign-in pending [BLOCKED on founder] |
| Client carrier / shop phone / Sunday hours / alert numbers | Unknown [BLOCKED on client] |

---

## 2. Complete requirements list (grouped)

**Voice:** female voice, natural, Canadian English first; later pa/hi/fr/es auto-detect + reply in caller's language; barge-in stop ≤400ms; response p50 ≤1.5s; AI disclosure first sentence; max call ~8 min; silence handling.
**Routing:** Toronto-time schedule (DST-aware), human-first ~10s in hours, AI direct after hours, no simultaneous answer, busy/no-answer/failed → AI, voicemail-race protection, human escape/transfer, fallback if AI down (partial lead + alert + sorry message), test number before real number, porting later.
**Conversation:** minimum questions, only missing essentials; fields name/phone/email/city/year/make/model/VIN(optional)/service/damage/mobile?/intersection/preferred time/insurance-vs-own; read-back phone/email/VIN; never promise price/coverage/slot/arrival/warranty; approved knowledge only (website allowlist, never old wrong-number page); urgency Normal/High/Accident/Critical-safety (injury → "call 911 now"); language confirm if unsure; never fake Punjabi fluency.
**Lead/records:** separate call/customer/lead/quote/job records + lifecycles; structured extraction; idempotent webhooks (duplicate = one record); partial lead on disconnect/urgent; lead+alert ≤60s after call end; audit trail; UTC stored, Toronto displayed.
**Technician screen:** phone-first, no jargon ("Today's calls", Call customer, Send quotation, Job booked, Done); card understandable in ~3s; quotation sheet technician types only price; status flow; urgent pinned; demo data labelled.
**Alerts:** WhatsApp utility template + email; urgent immediate + 15-min repeat; night normal = morning list (8 AM / Sun 10 AM); no VIN in WhatsApp; failed notification recorded + retried.
**Backend:** API + webhook receivers (signature-verified), narrow authenticated AI tools, backend validates every action, queue with retries/dead-letter, migrations, structured PII-safe logs, cost/usage tracking + alerts.
**Security/privacy:** auth + RBAC (technician/owner/admin), tenant isolation (future multi-shop), secrets management, encryption in transit/at rest (provider), rate limiting, webhook signatures, idempotency, retention/deletion, PIPEDA review, recording OFF default, no voiceprint biometrics, backups + restore test.
**Testing:** 360 test calls (120×3) before live; accents/noise/Bluetooth; price-pressure, insurance trap, interruption, urgent/911, language switching, wrong VIN/email; routing boundary tests; Playwright e2e + screenshot proof; regression gate.
**Launch:** demo → founder hears → client demo → test number pilot → shadow/after-hours → daytime overflow → real number port; daily monitoring; rollback plan.

---

## 3. Hybrid architecture (recommended shape)

```mermaid
flowchart LR
  Caller -->|dials shop number| Tel[Telnyx/Twilio<br/>routing front door]
  Tel -->|webhook: Toronto time?| W[Cloudflare Worker<br/>schedule + routing logic]
  W -->|shop hours| Human[Shop phone rings ~10s]
  Human -->|no answer / busy| AI[AI voice platform<br/>ElevenLabs or Vapi<br/>or LiveKit+Pipecat later]
  W -->|after hours| AI
  AI -->|webhook: lead + transcript| W
  W --> D1[(Cloudflare D1<br/>customers/calls/leads/quotes/jobs)]
  W --> Q[Cloudflare Queues<br/>alert retries]
  Q --> WA[WhatsApp utility alert]
  Q --> EM[Email alert Resend]
  Tech[Technician phone] --> Dash[Dashboard<br/>Cloudflare Pages + Access]
  Dash --> W
  W --> R2[(R2: exports/docs<br/>recordings only if enabled)]
```

**Call data-flow:** caller → telephony provider → Worker checks Toronto schedule → human leg 10s (recording off) → no-answer/busy/after-hours → AI leg → AI collects fields, read-back, urgency class → call-end webhook (signature-verified, idempotent) → lead saved in D1 → Queue → WhatsApp/email alert (urgent immediate, night normal held to morning) → technician card → Call customer → Send quotation (price typed by human) → Job booked → Done. AI/provider failure → partial lead + team alert + truthful sorry message.

---

## 4. Sixteen components — decision per component

| # | Component | Best pick for THIS case | Free/OSS alternative | Benchmark / cost | Licence | Risk | Label |
|---|---|---|---|---|---|---|---|
| 1 | Frontend hosting | Cloudflare Pages (dashboard static) | Vercel Hobby (demo only, non-commercial) | Pages static free/unlimited bandwidth; Vercel Pro $20/seat | — | Vercel Hobby licence breach if client production | RECOMMENDED |
| 2 | Backend/API | Cloudflare Workers Paid $5/mo | Next.js API on Vercel Pro $20; VPS Node | Workers free 100k req/day but 10ms CPU; Paid 10M req, CPU 30s | — | Free CPU cap breaks webhooks | RECOMMENDED |
| 3 | Primary DB | Cloudflare D1 (1 shop) — Postgres if SaaS/RLS firm | Supabase Free (demo), Neon free PG | D1 in $5 plan, 10GB/DB hard cap, Time Travel 30d; Supabase Pro $25 | SQLite/Postgres OSS | D1 no RLS, single-threaded, Workers-only access | RECOMMENDED (see §6) |
| 4 | Auth | Cloudflare Access (≤50 users free) + app roles | Supabase Auth (MIT), Keycloak Apache-2.0 (overkill) | Access $7/user after 50 (cliff) | MIT/Apache | Access gates entry; in-app RBAC still needed | RECOMMENDED |
| 5 | File storage | Cloudflare R2 (egress free) | Supabase Storage | R2 free 10GB, then $0.015/GB-mo | — | Recording off → ~$0 | RECOMMENDED |
| 6 | Voice runtime | Managed: ElevenLabs Agents (voice quality) vs Vapi (Punjabi provider choice) — test decides | Pipecat BSD-2 / LiveKit Agents Apache-2.0 self-host | Managed all-in ~$0.10–0.15/AI-min; OSS framework $0 + models/telephony | BSD/Apache | Punjabi quality unproven everywhere | BLOCKED on voice test |
| 7 | Real-time audio | Managed platform's stack | Self-hosted LiveKit SFU+SIP Apache-2.0 on Toronto VPS $20–24/mo | 1–3 concurrent calls light (estimate) | Apache-2.0 | Single VPS SPOF, UDP/NAT, toll fraud | RECOMMENDED managed now |
| 8 | STT | Paid streaming (Soniox/Gladia/Deepgram-class via Vapi, or ElevenLabs Scribe) | faster-whisper MIT (en/fr/es ok, pa FAILS), IndicWhisper/IndicConformer MIT (pa/hi), Parakeet CC-BY (en/fr/es, no pa/hi), Vosk Apache (no pa, ~10% en WER) | Paid STT inside $0.10–0.15/min; OSS = GPU/CPU ops | MIT/Apache/CC-BY | Stock Whisper pa WER 82–108% | RECOMMENDED paid; OSS pa sidecar test later |
| 9 | TTS (female) | ElevenLabs female (demo quality) | Kokoro-82M Apache-2.0 `af_heart` (en/hi/fr/es, NO pa, CPU, sentence-chunk), Piper (fastest, robotic, per-voice licence), Chatterbox MIT (clone, retired Aug 2026), Indic-Parler Apache (pa female Gurpreet, slow, gated) | Kokoro first-audio risk on long sentences; Piper ~180–283ms benchmark | Apache/MIT/mixed | NO mainstream OSS pa TTS | RECOMMENDED paid demo; Kokoro OSS fallback |
| 10 | LLM | Small API (GPT-4o-mini/Gemini Flash-Lite class) | Qwen3-4B/8B Apache-2.0 (pa/hi/fr/es listed, non-thinking mode) | API ~$0.001–0.002/call estimate; self-host GPU $504–650/mo | API terms / Apache | Self-host 100–1000× API cost at this volume | RECOMMENDED API |
| 11 | Jobs/queues | Cloudflare Queues (in $5 plan) | pg-boss MIT (if Postgres), BullMQ MIT+Redis (licence choice) | Queues free 10k ops/day 24h retention; Paid 1M ops, ≤14d | MIT | Weekend outage >24h on free | RECOMMENDED |
| 12 | Notifications | Email Resend free (3k/mo, 100/day) + WhatsApp utility via Telnyx/Twilio | — | WhatsApp Canada utility $0.0034 Meta + $0.004–0.005 provider/msg (verify in Meta dashboard) | — | WABA/template/payment setup | RECOMMENDED; WhatsApp BLOCKED on setup |
| 13 | Monitoring | Uptime Kuma MIT / hosted ping + provider dashboards; Sentry cloud free | Grafana AGPL (overkill), Sentry self-host FSL (not OSI, 16GB RAM) | Free tier enough at 1 shop | MIT/AGPL/FSL | PII in logs — scrub | RECOMMENDED |
| 14 | Backups/DR | D1 Time Travel 30d + scheduled export to R2; trunk fallback to shop phone | Supabase Pro daily 7d (PITR +$100/mo) | ~$0 on Cloudflare plan | — | Restore must be TESTED, not assumed | RECOMMENDED |
| 15 | Security/access | Cloudflare Access + Turnstile (free) + WAF free rules + webhook signatures + rate limit | Keycloak if enterprise SSO later | Turnstile free; WAF Pro $20–25 not needed | — | Tenant isolation in app code on D1 | RECOMMENDED |
| 16 | Analytics | App-level counts from D1 (calls/leads/cost per enquiry) | Grafana/Metabase later | $0 | — | Fake/demo numbers must never mix with real | RECOMMENDED |

**Rejected with reasons:** TEN (licence conditions + Agora dependency), Vocode (dead since 2024), Bolna (smaller ecosystem, closed dashboard, no Toronto advantage), XTTS/F5 weights (non-commercial), Dia (no fixed voice, en-only, slow), FreeSWITCH/Asterisk self-host (saves <$5/mo, big ops/security), Auth.js (maintenance-only, absorbed into Better Auth), Keycloak/Grafana/Sentry-self-host (overkill/heavy for 1 shop).

---

## 5. Voice deep-dive: managed vs LiveKit/Pipecat self-host

**Frameworks [VERIFIED licences]:** Pipecat github.com/pipecat-ai/pipecat BSD-2-Clause, Twilio/Telnyx WebSocket serializers, barge-in system frames, single Python process — lowest OSS effort. LiveKit Agents github.com/livekit/agents Apache-2.0 (turn-detector models separate LiveKit Model License), native SIP + cold transfer REFER, adaptive interruption — but needs LiveKit server + SIP service if self-hosted.
**LiveKit self-host stack:** server + Redis + livekit/sip + agent worker (omit Egress — recording off, heaviest part). Public IP, TLS, host networking, ports 443/7880/7881/UDP media/5060/RTP/TURN. Toronto VPS Vultr $20 (2vCPU/4GB) / DigitalOcean $24 — plausibly enough for 1–3 concurrent audio calls (estimate, unverified per-call resources).
**Human-first 10s:** telephony-first ALWAYS (provider rings human, then connects AI). LiveKit-first (caller answered into room, dial human out) = billing starts, ringback/voicemail logic becomes ours — reject that pattern.
**Latency/barge-in:** SFU adds little; STT+LLM+TTS+turn-detection dominate. No verified ms figures for our stack — benchmark on real Toronto calls is mandatory. Managed platforms claim sub-second class latency; our gate p50 ≤1.5s, barge-in ≤400ms.
**Punjabi path:** STT IndicWhisper-pa (~23% WER FLEURS, still high for VIN/names) or IndicConformer-pa (telephony unverified) vs paid Soniox/Gladia/Azure pa; TTS Indic-Parler Gurpreet (slow, gated) vs paid Azure pa-IN Vaani / ElevenLabs v3-v4 Punjabi (model-gated). Native-speaker test decides; fallback = understand Punjabi, reply simple Hindi/English, flag lead for Punjabi callback.
**Verdict:** demo + first production = managed voice (ElevenLabs vs Vapi test). Pipecat/LiveKit self-host becomes right when: multi-client volume amortises ops, data-control requirement appears, or managed Punjabi fails and Indic sidecars are needed. [RECOMMENDED]

## 6. D1 vs Supabase/Postgres — honest comparison

| Dimension | Cloudflare D1 (SQLite) | Postgres (Supabase/Neon) |
|---|---|---|
| Cost here | Included in $5/mo Workers Paid | Supabase Pro $25/mo; Neon usage-based (verify) |
| Relational fit | Plain CRUD+joins fine at 100 calls/mo | Rich types/JSONB/extensions/full-text |
| Concurrency | Single-threaded per DB (~1,000 qps @1ms/query, Cloudflare example) | True concurrent connections + pooling |
| Transactions | batch() atomic; NO interactive read-decide-write | Full interactive, isolation levels |
| RLS/multi-tenant | No RLS — app-code `WHERE tenant_id=?`, or DB-per-tenant | Native RLS — stronger SaaS isolation |
| Backups | Time Travel 7d free / 30d paid, always on | Pro daily 7d; PITR +$100/mo |
| Limits | 500MB/DB free, 10GB/DB paid HARD cap; daily row caps free (queries fail at cap) | 8GB disk Pro included, expandable |
| Export/lock-in | `wrangler d1 export` SQL; Workers-binding only, no connection string | pg_dump, portable anywhere |
| Free-tier trap | Row caps fail queries until 00:00 UTC | Pauses after 1 week idle, no backups free |
| Canada residency | No Canada pinning verified (EU/US seen) | Not verified either — check DPA |

**Storage ≠ object storage ≠ compute ≠ bandwidth ≠ backups ≠ request limits** — D1 price bundles DB+requests in $5; R2 separate (egress free); Supabase bundles DB+Auth+Storage+egress in $25; Vercel bundles hosting+functions $20/seat. Compare bundles, not line items.
**Verdict:** D1 for one shop (cheapest reliable, DB-per-tenant future viable). Switch trigger = firm multi-tenant SaaS with RLS-grade isolation or complex reporting → Postgres (Neon cheapest managed, Supabase if Auth/Realtime bundle wanted). Migration later = SQL dialect rewrite, data export clean. [RECOMMENDED]

---

## 7. Cost scenarios (100 calls/mo, ~300 AI min/mo; estimates labelled)

Assumptions: 3-min avg AI call; human-ring legs short; recording off; WhatsApp ~100 utility alerts; FX C$1.438/US$1.

### A. Demo (one-time, test number) — ≈ US$0–15 total (≈ C$0–22)
ElevenLabs free 15 min OR Vapi $5 credit; Cloudflare/Supabase/Vercel/Resend free tiers $0 (demo only, caveats §0.5); Telnyx/Twilio paid account number ~$1 + few $ minutes (Twilio trial likely blocked India→Canada). WhatsApp demo only if WABA+template ready, else email.

### B. Small production, 1 shop — ≈ US$34–55/mo (≈ C$49–79/mo)
| Line | Managed voice (recommended) | Self-host LiveKit variant |
|---|---|---|
| Cloudflare Workers Paid (Pages/Workers/D1/R2/Queues/Access) | $5 | $5 |
| Toronto VPS (LiveKit+SIP+Redis+agent) | — | $20–24 |
| AI voice 300 min | ElevenLabs ~$24 (300×$0.08) + LLM ~$0.2, OR Vapi ~$25–39 all-in estimate | Paid STT ~$1–3 estimate + Kokoro TTS $0 (CPU) + LLM ~$0.2 |
| Telephony (number + inbound + ring legs) | ~$4–7 (Telnyx cheapest: number from $1, inbound ~$0.0052/min; Twilio number $1.15, inbound $0.0085 — verify live) | same ~$4–7 |
| Email/WhatsApp/monitoring/backup | ~$1 | ~$1 |
| **Total** | **≈ $34–52/mo** | **≈ $30–40/mo + ops time + SPOF risk** |

Self-host saves little/nothing once VPS counted, and adds failure modes. Fixed hosting choice matters more: Cloudflare $5 vs Vercel Pro $20 + Supabase Pro $25 = $45 (old costing) — hybrid saves ~$40/mo. [RECOMMENDED hybrid; prices VERIFIED where cited, totals are estimates]

### C. Multi-business SaaS (illustrative: 10 shops × 300 AI min = 3,000 min) — ≈ US$320–420/mo (≈ C$460–604), ~$32–42/shop
Cloudflare $5–25 + Postgres/RLS (Supabase Pro $25 or Neon usage) + AI 3,000×$0.08–0.13 = $240–390 managed (or LiveKit VPS $40–48 + paid STT/TTS APIs) + telephony ~$40–60 + monitoring/support tooling. At this scale self-host LiveKit + Kokoro/Indic sidecars starts winning on margin IF ops is staffed. [ASSUMPTION — re-price at real volume]

**Break-even rule:** self-host models only when monthly AI minutes × $0.10–0.15 clearly exceeds fixed GPU/VPS + ops cost. At 300 min/mo it does not.

## 8. Free-tier limits + upgrade triggers

| Service | Free limit | Breaks when | Upgrade |
|---|---|---|---|
| ElevenLabs | 15 agent min/mo, 4 concurrent | ~5 demo calls | Starter $6/75min, extra $0.08/min |
| Vapi | $5 credit, US-only free number | Toronto number needed | $0.05/min + providers; import Telnyx/Twilio |
| Twilio trial | 30d/75min, verified numbers, signup country | Calling Canada client from India account | Paid account |
| Cloudflare Workers | 100k req/day, 10ms CPU | Webhook logic CPU | Paid $5/mo ← do at production |
| D1 | 500MB/DB, daily row caps, 7d restore | Cap hit = queries fail | In $5 plan: 10GB, 30d restore |
| Queues | 10k ops/day, 24h retention | Consumer down over weekend | In $5 plan: 1M ops, ≤14d |
| Access | ≤50 users | 51st user = all seats $7/user | Pay or app-level auth |
| Supabase | 500MB, pauses 1wk idle, no backups | Production/demo idle | Pro $25/mo |
| Vercel Hobby | 100GB transfer, non-commercial | Paying client production | Pro $20/seat — or move to Cloudflare |
| Resend | 3k/mo, 100/day | >100 alerts/day | Pro $20/mo |
| WhatsApp | Inbound free; utility $0.0034 Meta + provider fee (verify) | No WABA/template/payment method | Setup, not tier |

## 9. Security / privacy [RECOMMENDED unless noted]
Auth: Cloudflare Access + app RBAC (technician/owner/admin), least privilege. Tenant isolation: app-code tenant_id on D1 now, RLS if Postgres/SaaS. Secrets in provider secret stores, never in repo/chat. Webhooks: signature verification + idempotency keys + replay protection. Queue retries with backoff + dead-letter + failed-notification recovery record. Rate limit + Turnstile on public forms, WAF free rules. PII-safe logs (no VIN/phone in plain logs/WhatsApp). Retention/deletion policy + export process. Recording OFF default; transcript retention defined. No voiceprint biometrics. Backups: D1 Time Travel + scheduled export to R2 + restore TEST. PIPEDA: privacy notice, DPA/subprocessor check for every US vendor, Canada residency confirmation [BLOCKED — provider/legal]. AI tools narrow + authenticated; backend authorizes every action; quotations human-approved only.

## 10. Scalability / migration
1 shop → D1 + managed voice. 5–20 shops → DB-per-tenant D1 or Postgres+RLS decision point; LiveKit self-host re-evaluated; per-shop numbers/trunks; cost-per-enquiry tracking. Exit/portability: D1 SQL export, standard SIP/telephony, prompt/knowledge in repo, lead data export defined in client agreement. Lock-in risks ranked: voice platform prompt/tools (medium), D1 Workers-only access (medium), WhatsApp template/WABA (low), Cloudflare Access (low).

## 11. Implementation phases (after founder approval)
0. Unblock: ElevenLabs Google login, GitHub repo allow, client carrier/shop-phone/Sunday-hours/alert contacts. [BLOCKED items]
1. English voice test: ElevenLabs vs Vapi same script, 5 test calls (english-demo-pack.md), latency/barge-in measured.
2. Test number: Telnyx/Twilio paid account, human-first 10s routing live test incl. voicemail race + billing legs.
3. Backend: Cloudflare Worker + D1 schema (call/customer/lead/quote/job separate), webhook idempotency, Queue alerts (email first, WhatsApp when template ready), dashboard on Pages+Access wired to real data.
4. Client demo → charges decision → Punjabi/Hindi test (paid vs Indic), French/Spanish after.
5. Hardening: 360 test calls, security/privacy checks, backup restore test, monitoring, fallback drill.
6. Controlled launch: after-hours → overflow → port real number (carrier timeline unknown, up to ~4 weeks per research/06) → daily monitoring.

## 12. Decisions needing confirmation
- Founder: approve hybrid Cloudflare-first architecture? [BLOCKED — approval]
- Founder: ElevenLabs Google login tap; GitHub "All repositories" allow. [BLOCKED]
- Founder/client: charges/pricing (not decided). [BLOCKED]
- Client: carrier + porting consent, shop phone + voicemail off, backup technician, Sunday 10 vs 11 AM, holidays, alert WhatsApp/email, call volume, services/service area, warranty/mobile/same-day wording, recording policy. [BLOCKED]
- Provider verification live: Telnyx vs Twilio Canada rates/porting fee/Toronto number inventory, ElevenLabs Punjabi model in dashboard, Meta WhatsApp Canada rate in dashboard, D1/Supabase residency + DPA. [ASSUMPTION until verified]

## 13. Sources (key)
Frameworks/STT: github.com/pipecat-ai/pipecat · github.com/livekit/agents · github.com/openai/whisper · github.com/SYSTRAN/faster-whisper · huggingface.co/nvidia/parakeet-tdt-0.6b-v3 · github.com/k2-fsa/sherpa-onnx · github.com/AI4Bharat/vistaar · huggingface.co/ai4bharat/indic-conformer-600m-multilingual
TTS/LLM: huggingface.co/hexgrad/Kokoro-82M · github.com/rhasspy/piper · github.com/resemble-ai/chatterbox · qwenlm.github.io/blog/qwen3 · developers.openai.com/api/docs/models/compare
Telephony/free tiers: twilio.com/en-us/voice/pricing/ca · twilio.com/docs/usage/trials · telnyx.com/phone-numbers/canada · plivo.com/voice/pricing/ca · signalwire.com/pricing · vapi.ai/pricing · docs.vapi.ai/free-telephony · supabase.com/pricing · vercel.com/pricing · resend.com/pricing
Infra: developers.cloudflare.com/workers/platform/pricing · developers.cloudflare.com/d1/best-practices/import-export-data · supabase.com/llms-full.txt · twilio.com/docs/voice/twiml/dial
Prior local research: research/02 (platform/telephony), 06 (costing), 07 (multilingual), MASTER-SPEC.md, RULES.md, HYBRID-BRIEF.md.
Secondary-source figures (ElevenLabs pricing page, Meta WhatsApp Canada rate, VPS list prices, some licence summaries) are marked verify-live in the tables above — do not quote client until confirmed in provider dashboards.
