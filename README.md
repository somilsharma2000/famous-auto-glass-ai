# Famous Auto Glass — AI Receptionist + Business Operations System

One product, one place. Not just a voice bot: AI receptionist + technician operations,
configurable for other businesses later. Open-source route (founder decision 2026-12-13),
English first, then Punjabi/Hindi/French/Spanish auto-detect.

**How it works:** Customer calls → shop hours: human rings first 10s → no answer: AI talks,
collects details → technician gets card + alert → types only price, sends quotation → job booked → done.
AI never promises price, insurance coverage, or a confirmed slot. Recording OFF by default.

**One link:** https://famous-auto-glass-ai-gamma.vercel.app/ (Talk to AI | Technician screen | Admin, no login)

## Structure
```
apps/web/            Talk page (demo.html) + Technician screen (index.html) + Admin (admin.html)
apps/api/            Business APIs + routing.js (human-first 10s)
apps/voice-agent/    LiveKit agent (agent.py) + historical OSS loop evidence
packages/business-rules/  AI brain: rules.md, behaviour.md, business-knowledge.md
packages/contracts/  Shared schemas (lead-schema.json)
database/            PostgreSQL FINAL authoritative DB (D1 rejected); schema.sql
tests/               Scenarios + benchmark acceptance targets
docs/                MASTER-SPEC, BACKEND, FAILURE-REGISTER, REGULATIONS, RULES,
                     PRODUCT-PLAN, MISSING-CHECKLIST, research
packages/business-rules/ also: dialogue-scripts.md (situation-wise jawab)
infrastructure/      Local / Staging / Production separation
.github/workflows/   CI quality gates
```

## Phases 0–7 (status honest, 2026-12-13)
| Phase | Work | Status |
|---|---|---|
| 0 Discovery & audit | Website audit, form fields, platform research | ✅ Done |
| 1 Product & governance | Rules, behaviour, knowledge, benchmarks | 🟡 Drafted, freeze pending |
| 2 Technical foundation | GitHub repo, CI, environments | 🟡 Public repo https://github.com/somilsharma2000/famous-auto-glass-ai ; CI file push blocked (workflow permission) |
| 3 Backend & data | Auth, customers/leads/quotes/jobs, notifications | 🟡 Local backend: atomic transaction, webhook ledger, outbox, tenant isolation, roles; local test suite + E2E 15/15 pass (see docs/PHASE-CONTINUITY.md for current counts); NOT hosted |
| 4 Live voice agent | Loop 2.80s, streaming first-audio base 2.19s/tiny 1.42s; LiveKit skeleton; telephony/LLM pending | 🟡 Partial, latency target NOT met |
| 5 Dashboard | Demo live; API-wired locally (real leads via ?api=), login/roles hosted pending | 🟡 Partial |
| 6 Quality & security | 360 test calls, permission/load/recovery tests | ⬜ Not run |
| 7 Controlled pilot | Test number → limited real calls → real number | ⬜ Blocked on telephony + client inputs |

## Benchmark acceptance table (targets, validated in staging — not guarantees)
| Area | Target | Current evidence |
|---|---|---|
| Voice latency | p50 ≤1.5s, p95 ≤2.5s | Loop 2.80s total / ~2.12s first-audio est. — NOT met yet |
| Routing | 100% configured tests | 9/9 timing tests (logic only, not carrier proof) |
| Lead persistence | ≥99.5% | Atomic tx + crash-simulation test pass (local); hosted % not measured |
| Duplicate leads | 0 in suite | 0 in local suite (idempotency + webhook ledger tests) |
| Unauthorized access | 0 | 401/403 + cross-tenant 404 tests pass (local) |
| API p95 | ≤500ms excl. AI | Lead create 5–8ms local; hosted p95 not measured |
| Backup restore | Succeeds | Not tested |
| Rollback | Tested | Not tested |
| Never-promise violations | 0 | Script rules written, call tests pending |

## Missing / blocked (full list: docs/MISSING-CHECKLIST.md)
- Canadian test number ($1+$1/mo shown on Telnyx; Trial blocked, India $8.50 > $5 trial balance; founder no card/KYC — demo via browser voice, client pays on his ID after approval)
- Client inputs: carrier/porting, shop phone + voicemail OFF, Sunday 10 vs 11, alert WhatsApp/email, call volume, warranty/recording policy
- PostgreSQL FINAL (D1 rejected, no second primary); hosted Postgres + migrations pending
- Punjabi solution (no OSS voice yet — Indic/paid test needed)
- 360 test-call gate, security/permission tests, backup restore drill

## How the founder operates it
- One link, phone par dashboard: "Today's calls"
- Nayi call → card + alert; Call customer / Send quotation (sirf price) / Job booked / Done
- Founder ka kaam: dekhna + client ko report. System chalana, sudharna, test karna = Muse ka kaam
- Seekhna: har call review → galti list → rules/knowledge sudhar → test → live (model khud nahi seekhta)

## Cost (estimates, labelled)
Demo ~US$0–15. Earlier ~US$34–55/mo estimate assumed D1 — INVALID after
PostgreSQL final decision; recalc with managed Postgres before quoting.
Do NOT give client a fixed monthly price from the old estimate.

## Rules
No fake buttons presented as real, no invented data, no price promises by AI,
recording off by default, test number first, real number only after proof.
