# Architecture audit notes (ChatGPT audit pasted by founder 2026-12-13)

Accepted direction:
- Product = AI Receptionist + Business Operations System, configurable for other businesses later; not just voice bot.
- Biggest mistake to avoid: coding before architecture/rules/testing decided. Architecture + acceptance criteria approve first, then phased implementation.
- Six parts: Product, AI Brain, Data, Infrastructure, Development Environment, Quality/Testing.
- Environments mandatory: Local / Staging / Production, separate DB/secrets/numbers/webhooks/storage; staging never touches real customers.
- GitHub = source of truth; monorepo proposed (apps/web, apps/api, apps/voice-agent Python; packages/contracts, business-rules, shared-types; database/migrations; tests/*; infrastructure/*; docs/*; .github/workflows). Inspect existing before moving anything.
- TypeScript dashboard/API, Python LiveKit agent, shared versioned contracts; voice agent writes only via authorized backend actions, no direct DB writes.
- One authoritative database only. Postgres preferred if multi-tenant SaaS/complex relations/reporting/transactions primary; Supabase managed option; R2 files, Workers edge APIs. (Our report recommended D1 for 1 shop — decision pending founder: D1 cheap-now vs Postgres SaaS-ready.) [SUPERSEDED 2026-12-13: PostgreSQL FINAL, D1 rejected.]
- Benchmarks proposed: voice latency p50 ≤1.5s p95 ≤2.5s end-to-end, interruption scenarios pass, routing 100%, lead persistence ≥99.5%, duplicate leads 0, unauthorized access 0, API p95 ≤500ms excl AI, dashboard mobile+desktop, recovery retry, backup restore, rollback tested.
- P0 risks: carrier routing, voicemail detection, hallucination, tenant isolation, duplicate/out-of-order events, transfer verification, public API data leak, crash recovery.
- AI Brain specs before coding: product, business rules, behaviour, knowledge/memory governance, permission matrix, data/action governance, failure recovery, evaluation, security, onboarding. AI gets only call-relevant knowledge.
- Phases 0-7: discovery/audit, governance design, foundation, backend/data, voice, dashboard, quality/security, controlled pilot.
- Status honesty: 9 timing tests pass ≠ carrier routing/voicemail/real-call/production proof.
- Five decisions: database, LiveKit self-host vs cloud, telephony feasibility, AI model combo, client-vs-SaaS architecture.
