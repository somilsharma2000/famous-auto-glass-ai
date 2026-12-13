# PROJECT STATUS — Famous Auto Glass AI Voice Agent

> **SUPERSEDED SNAPSHOT (cleanup 2026-12-13):** percentages/counts below are
> historical. Current truth: `docs/PHASE-CONTINUITY.md` +
> `docs/MASTER-PRODUCTION-AUDIT.md`. Do not quote % from this file.

Updated: 2026-12-13. Verified against repo files + tests run this day, not summaries.
Founder constraint: **no card, no KYC, no money from founder. Demo free. Client pays on his own ID/card after demo.**
Stage: **Demo/Prototype only. Not ready for real customer calls.**

## Honest overall

- Production-ready: **~38%**
- English demo assets: **~60%**
- Live phone demo today: **0%** (no number, no LiveKit session, no STT/LLM/TTS wired into a call)

## Component-wise: needed / done / remaining

| Component | Needed | Done (verified) | Remaining | % |
|---|---|---|---|---:|
| Human-first routing | Shop phone rings ~10s (Mon–Sat 8–22, Sun 10–16 Toronto), AI on no-answer/busy/voicemail, after-hours AI direct | `apps/api/routing.js` hours/DST, TwiML dial, AMD→AI, press-1 screening, callback promise only if lead saved; routing tests 7/7 incl. boundaries | Not mounted in running server; Twilio-shaped vs Telnyx/LiveKit SIP decision; no signature verify; outcome not persisted; no carrier/voicemail-race test; 11–15s timing unproven | 55 |
| AI voice agent | LiveKit agent, streaming STT, LLM+brain, female TTS, barge-in, field capture + read-back, p50 ≤1.5s | `agent.py` greeting/AI disclosure, brain loader, never-promise guard, urgency/911, lead POST; guards 11/11; offline loop faster-whisper+Piper exact on clean synthetic, first-audio 2.19s base / 1.42s tiny | No live session: STT/LLM/TTS not plugged, no dialogue state/tools/VAD test; latency target not met on base; voice robotic; no requirements/models in repo | 35 |
| Lead capture / backend / Postgres | Atomic lead save, idempotent, partial lead, tenant isolation, hosted Postgres+RLS | Local Node/SQLite `POST /calls` atomic txn, dedupe, crash recovery, price-promise 422; server 10/10, P0 6/6, E2E 15/15 (re-verified 2026-12-13 after enum fix); Postgres schema 13 tables + RLS written | Postgres never applied/tested; no hosting/migrations/worker/backup/monitoring; partial lead not incremental mid-call; schema subset stored | 45 |
| Technician dashboard | Simple phone-first cards, call/quote/job actions, real login | `apps/web/index.html` plain labels, demo labelled, API mode renders local leads, quote/status actions | Static file, token-in-URL, no login/roles/admin screens, no rendered mobile proof in repo, DECLINED/CANCELLED shown as Done | 55 |
| Alerts / WhatsApp | Urgent immediate, night morning-list, ≤60s, no VIN in WhatsApp | Notification+outbox rows atomic with lead, dedupe, rules documented | **No sender code** — no WhatsApp/email/SMS worker, retry, scheduler, delivery proof. WhatsApp needs client Meta payment method (utility $0.0034/msg Canada) | 35 |
| Quote / job booking | Technician price only, send quote, customer approval, job schedule | Quote endpoint role-gated, approved_by from auth, insurance no-price-promise; jobs table/schema | Quote recorded not sent (false-sent risk), no approval link/calendar/job endpoints/workflow | 45 |
| Multilingual | English first, then Punjabi/Hindi/French/Spanish auto-detect, native-tested | Order + draft scripts + never-fake-fluency rule; research: Punjabi OSS TTS unsolved | Zero multilingual code/voice/native test | 10 |
| Auth / security | Real login, roles, tenant isolation, webhook verify, rate limit | Bearer token→tenant/role, timing-safe, cross-tenant 404, role 403, RLS design; P0 pass | No login/session/2FA, CORS *, no rate-limit/signature/retention/export; hosted RLS untested | 55 |
| Docs / rules / failures | Dialogue scripts, regulations, failure register, backend doc, benchmarks | Strongest part: research 01–08, dialogue-scripts, FAILURE-REGISTER (30), BACKEND, REGULATIONS, brain rules; 30/120 scenarios | Stale copies outside repo (old MASTER-SPEC/RULES/WORKFLOW: Twilio/ElevenLabs/recording); client confirmations open | 75 |
| Hosting / deployment | Hosted API+DB+dashboard+agent, staging, CI tests, backup/rollback | Demo dashboard on Vercel (sample data); CI file exists | No package/Docker/env/migrations/staging/monitoring; CI runs syntax only, not tests | 35 |
| Telephony | Canada test number, SIP→LiveKit, carrier forwarding, voicemail off | Research + routing design; Telnyx Trial checked live: Canada $1+$1/mo shown but blocked, India $8.50 > $5 balance | No number/trunk/carrier proof. Canada needs client-paid Verified/KYC path | 5 |

## Free demo path (research 2026-12-13, sources in chat report)

- **LiveKit Cloud Build free**: $0, no card, 1 free US inbound number, 50 inbound min/mo, 1,000 agent min, $2.50 inference credit (~50 min real cap), browser Playground demo no phone needed. Unverified: free number claim from India account; idle cold-start 10–20s risk — test before client demo.
- **Hosting free**: Vercel dashboard/API + Neon Postgres (no card, no expiry; no Canada region). Supabase ca-central-1 if Canada residency, but pauses after 1 week idle. Vercel Hobby non-commercial — production needs paid/move. Render free sleep unsafe for call webhooks.
- **Alerts free**: email (Resend/Brevo free) + dashboard. WhatsApp blocked until client Meta payment method.
- **Canada production (client-paid)**: Telnyx Verified / Twilio $1.15/mo / VoIP.ms $1.10/mo + $15 deposit; inbound <1¢/min. Exact 10s human-first only guaranteed if AI number is front door (port/forward to programmable number, dial human 10s → LiveKit SIP). Conditional carrier forwarding ring time often ~20s, voicemail must be off.

## Critical path to client demo

1. LiveKit free account + project + free US number / Playground (founder OTP only, no card).
2. Wire agent: streaming STT → LLM+brain+guards → female TTS, short-ack-first, barge-in; measure latency on real speech.
3. Conversation → POST /calls → dashboard card live; email/dashboard alert labelled honestly.
4. Host API+Postgres free (Neon), apply schema, RLS/tenant tests, dashboard login.
5. Pressure tests: price/insurance, VIN/phone read-back, urgency/911, hang-up partial lead, never-promise = 0 violations.
6. Client demo (browser link + US number) → client pays on his ID → Canada number, WhatsApp, carrier routing, 360-call gate → real number live.

## Blockers

- Founder: no card/KYC/money (by design — free demo only).
- Client inputs: carrier, shop first-ring phone, voicemail off, Sunday 10 vs 11, alert WhatsApp/email, warranty/service-area/ADAS rules, recording/privacy approval.
- Technical: live voice latency/quality, Punjabi voice, voicemail race, hosted Postgres/RLS proof.

## Risks

- Quoting fixed price/date now would be false. Quote recorded≠sent, alert row≠delivered — never claim otherwise.
- Free tiers hard-cap/pause; demo must be rehearsed same day.
- Simultaneous ring human+AI loses race; do not use.

## Batch 2026-12-13b (English only, locally-closable gaps closed)
- Routing mounted in server `/voice/*`, Twilio signature verify, outcomes persisted to audit_log.
- Email outbox worker (Resend, env keys; no keys = skipped honest), lead alert + quote email, QUOTE_SENT only after provider confirm.
- Dashboard login (scrypt + HMAC session, rate-limited), no token-in-URL needed.
- Voice agent LiveKit wiring code ready for keys (STT/LLM/TTS, save_lead tool, female voice), requirements + env example.
- Hosting config: package.json, vercel.json, .env.example, docs/HOSTING.md.
- Tests: node 32/32, E2E 15/15, voice guards 11/11.
- Still truly external: LiveKit login/keys + live call proof, client info (carrier/shop phone/Sunday/alerts), client-paid Canada number + WhatsApp, hosted Postgres RLS proof, legal review.

## Batch 2026-12-13 Team 2 (backend lead→dashboard wiring + hosting prep)
- Journey proven in tests: voice save_lead payload (ai role) → POST /calls
  → dashboard login session → GET /leads visible; repeat caller = 2nd lead.
- Bugs fixed: .env.example gitignored (would not push), CI missing newest
  test file, save_lead phone-as-call-id dedupe, guard not wired to TTS,
  sync POST blocking audio, dashboard URL token + misleading status labels,
  Postgres schema apply-failure (missing column), outbox burning attempts
  with no recipient, garbage vehicle fields 500→400.
- Hosting prep: Dockerfile, database/apply-neon.sh, richer /health.
- Tests: node 37/37, E2E 15/15, voice guards 15/15.
- Still external: LiveKit keys/live call, Neon account + RLS proof +
  Postgres driver wiring, API host account, client info, Canada number.

## Batch 2026-12-13 Team 3 (QA benchmarks, English only)
- Adversarial probe: 31/31 never-promise bypass phrasings were ALLOWED by
  guard (bucks/range/worded price, deductible waived, premium, fully
  covered, warranty years, in stock, % off, recording claim,
  emergency-contacted, legal-to-drive, minute promises, repair/replace
  decision) + approved refusals ("can't promise coverage", "feel free")
  were BLOCKED. Guard hardened, false positives fixed, replacement text
  passes own guard. Regression: apps/voice-agent/test_qa_regression.py
  (wired into npm test + CI).
- Urgency classifier missed child/pet locked in, break-in in progress,
  hurt, smoke (scenarios 25-26 classified normal); bare "today" false-high;
  "nobody hurt" negation missing. All fixed + tested.
- behaviour.md English greeting claimed "team is on another call"
  (dialogue-scripts forbids) — fixed; pa/hi drafts still carry it, fix at
  native check. GREETING_AFTER_HOURS added but entrypoint does not select
  it yet; emergency_line() still never called live (911 = prompt only).
  Register B12/B13 added (timing has no backend column, folded in summary).
- Tests after QA: node 37/37, E2E 15/15, voice guards 15/15, QA
  regression 14/14. Latency p50 ≤1.5s still NOT met (2.19s base / 1.42s
  tiny, clean synthetic only). No live call proof — demo/prototype only.

## Founder rulings 2026-12-13 (later) — implemented locally
- Branding in client name (Famous Auto Glass) everywhere client-facing.
- Business-level control: owner full; manager/technician defaults; per-user
  custom `permissions` override (permissions.js, enforced API + Team tab).
- Calls/leads/reports: GET /calls, /leads, /reports/summary + Reports tab.
- Dashboard super simple, phone + laptop (responsive grid), plain labels.
- One-click WhatsApp: team forward summary (name/phone/VIN/model/glass,
  simplest form) + auto quotation template to customer via wa.me link.
  Honest: link ready, technician taps Send; auto-send = client-paid later.
- CLIENT DEMO RULE: own branded page, NO login, NO provider/stack reveal,
  NEVER send client any builder/provider link. Voice via own /demo/token
  endpoint (generic {url,token}, rate-limited, 503 honest if unconfigured).
  Limit: a web developer with devtools can still see network endpoints —
  visible branding/login/stack is hidden, network inspection cannot be
  fully prevented in a browser demo.
