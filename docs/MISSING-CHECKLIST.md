# Missing Checklist — exhaustive gap list (2026-12-13)

## P0 — Production blockers
- [ ] GitHub repo create + push (App permission: founder allow "All repositories"; create_repository 403)
- [ ] Architecture freeze approval (database, LiveKit/Pipecat hosting, telephony, AI rules)
- [ ] Database final: Postgres (recommended) vs D1; schema, migrations, RLS/tenant isolation
- [ ] Telephony account + Canadian test number (Telnyx/Twilio rates live-verify)
- [ ] Client carrier for 647-513-0423: porting/forwarding feasibility, real carrier routing test
- [ ] Shop phone that rings first + voicemail/screening OFF confirmed (voicemail race)
- [ ] Human-first 10s on real carrier (AI greeting 11–15s accepted; exact timing tune on test number)
- [ ] Backend APIs + auth + authorization (voice agent only via authorized actions)
- [ ] Lead pipeline: call → structured lead → dashboard card → alert ≤60s, idempotent, partial-lead on disconnect
- [ ] Real LLM brain wired to rules/knowledge (placeholder rule brain in loop test only)
- [ ] Streaming STT/LLM/TTS to hit latency p50 ≤1.5s (loop test 2.80s — not met)
- [ ] VAD + barge-in/interruption handling tested
- [ ] Transfer/escalation to human with result verification (never claim success on failure)
- [ ] Security: webhook signatures, rate limiting, secrets management, PII-safe logs, no public customer data
- [ ] Recording/transcript policy: client + legal approval (default OFF), PIPEDA/consent/retention
- [ ] Backup + restore drill, rollback tested, crash recovery (no lost pending work)

## P1 — Before launch
- [ ] Client confirmations: Sunday 10 vs 11, holidays, alert WhatsApp/email, backup technician, call volume
- [ ] Business knowledge confirm: warranty wording, mobile charges, service area, same-day conditions, ADAS process, parts process
- [ ] Dashboard real data + login + roles (technician/owner/admin), mobile+desktop flows
- [ ] Quotation flow: price/tax validation, technician approval before send, insurance version no $0 promise
- [ ] Appointment availability check before any confirmation
- [ ] Notifications: WhatsApp utility template/WABA + email, retry without duplicates, morning list for night calls, urgent repeat
- [ ] Phone/email/VIN read-back accuracy tests (VIN flagged if unverified)
- [ ] Accent/noise/Bluetooth test calls; wrong-number/spam/complaint branches
- [ ] 360 test-call gate (120 scenarios × 3) incl. price-pressure, urgent/accident/911
- [ ] Permission/isolation tests (0 unauthorized), load test, failure-injection (provider down fallback)
- [ ] Monitoring/alerts (uptime, errors, cost caps/usage alerts), audit logs
- [ ] Staging environment separate (DB/secrets/number/webhooks) + CI gates beyond syntax checks
- [ ] Privacy policy / terms / warranty pages for client website
- [ ] Charges/pricing decision by founder (setup + monthly), account ownership + payment method

## P2 — Scale / SaaS readiness
- [ ] Punjabi voice solution (OSS gap: Indic models or paid; native-speaker test) + Hindi/French/Spanish auto-detect
- [ ] Multi-tenant isolation at 100 clients, per-client usage/billing, onboarding config flow
- [ ] Knowledge versioning + prompt regression tests, model/provider switching
- [ ] Data export/deletion, multi-region recovery, autoscaling concurrent calls
- [ ] LiveKit self-host vs cloud cost/ops re-evaluation at scale; vendor lock-in migration plan
- [ ] Fine-tuning from call data (only with permission + enough data)
- [ ] Website upgrades: fix wrong numbers/hours, form friction, reviews, photo upload (separate from voice price)
