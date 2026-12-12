# Famous Auto Glass — AI Receptionist + Business Operations System

One product, one place. Not just a voice bot: AI receptionist + technician operations,
configurable for other businesses later. Open-source route (founder decision 2026-12-13),
English first, then Punjabi/Hindi/French/Spanish auto-detect.

**How it works:** Customer calls → shop hours: human rings first 10s → no answer: AI talks,
collects details → technician gets card + alert → types only price, sends quotation → job booked → done.
AI never promises price, insurance coverage, or a confirmed slot. Recording OFF by default.

**Live demo:** https://famous-auto-glass-ai.vercel.app (technician screen, sample data labelled demo)

## Structure
```
apps/web/            Technician/admin dashboard (demo index.html)
apps/api/            Business APIs + routing.js (human-first 10s)
apps/voice-agent/    Open-source voice loop (faster-whisper + brain + Kokoro/Piper)
packages/business-rules/  AI brain: rules.md, behaviour.md, business-knowledge.md
packages/contracts/  Shared schemas (lead-schema.json)
database/            Schema plan (Postgres recommended, decision pending)
tests/               Scenarios + benchmark acceptance targets
docs/                Master spec, product plan, architecture audit, research, MISSING-CHECKLIST
infrastructure/      Local / Staging / Production separation
.github/workflows/   CI quality gates
```

## Phases 0–7 (status honest, 2026-12-13)
| Phase | Work | Status |
|---|---|---|
| 0 Discovery & audit | Website audit, form fields, platform research | ✅ Done |
| 1 Product & governance | Rules, behaviour, knowledge, benchmarks | 🟡 Drafted, freeze pending |
| 2 Technical foundation | GitHub repo, CI, environments | 🟡 Local monorepo + CI ready; GitHub push blocked (permission) |
| 3 Backend & data | Auth, customers/leads/quotes/jobs, notifications | 🟡 Local backend built + 10/10 tests pass (2026-12-13); NOT hosted, no real data/telephony yet |
| 4 Live voice agent | Loop test done (2.80s); telephony/barge-in/LLM pending | 🟡 Partial |
| 5 Dashboard | Demo live; real data/auth not wired | 🟡 Partial |
| 6 Quality & security | 360 test calls, permission/load/recovery tests | ⬜ Not run |
| 7 Controlled pilot | Test number → limited real calls → real number | ⬜ Blocked on telephony + client inputs |

## Benchmark acceptance table (targets, validated in staging — not guarantees)
| Area | Target | Current evidence |
|---|---|---|
| Voice latency | p50 ≤1.5s, p95 ≤2.5s | Loop 2.80s total / ~2.12s first-audio est. — NOT met yet |
| Routing | 100% configured tests | 9/9 timing tests (logic only, not carrier proof) |
| Lead persistence | ≥99.5% | Not built/tested |
| Duplicate leads | 0 in suite | Not tested |
| Unauthorized access | 0 | Not tested |
| API p95 | ≤500ms excl. AI | Not built |
| Backup restore | Succeeds | Not tested |
| Rollback | Tested | Not tested |
| Never-promise violations | 0 | Script rules written, call tests pending |

## Missing / blocked (full list: docs/MISSING-CHECKLIST.md)
- GitHub push: founder must allow "All repositories" for the GitHub App
- Telephony account + Canadian test number (Telnyx/Twilio)
- Client inputs: carrier/porting, shop phone + voicemail OFF, Sunday 10 vs 11, alert WhatsApp/email, call volume, warranty/recording policy
- Database final decision (Postgres recommended vs D1)
- Punjabi solution (no OSS voice yet — Indic/paid test needed)
- 360 test-call gate, security/permission tests, backup restore drill

## How the founder operates it
- One link, phone par dashboard: "Today's calls"
- Nayi call → card + alert; Call customer / Send quotation (sirf price) / Job booked / Done
- Founder ka kaam: dekhna + client ko report. System chalana, sudharna, test karna = Muse ka kaam
- Seekhna: har call review → galti list → rules/knowledge sudhar → test → live (model khud nahi seekhta)

## Cost (estimates, labelled)
Demo ~US$0–15. Small production (100 calls/mo, ~300 AI min): ~US$34–55/mo hybrid;
open-source voice route: server/Cloudflare ~US$5–25 + number/minutes ~US$5–10 + tokens mamuli.

## Rules
No fake buttons presented as real, no invented data, no price promises by AI,
recording off by default, test number first, real number only after proof.
