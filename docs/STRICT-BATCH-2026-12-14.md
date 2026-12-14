# Strict Batch — 2026-12-14 (Devil + Guardian, RULES.md)

Proof: `npm test` exit 0 — node 130 pass, E2E 15/15, voice guards 18,
QA regression 21. Every claim below is test-backed or labelled BLOCKED.

## Cost caps — enforced, not just reported
- **Per-call cap:** `PER_CALL_COST_CAP_CENTS` (hosted default 80¢,
  local default 150¢) + `MAX_CALL_SEC` 600. Billable seconds and
  estimated cost are capped by both; flag `per_call_cost_cap`.
  Demo session token expiry cut 900s → 600s.
- **Monthly cap:** `MONTHLY_BUDGET_CENTS` default 15000 ($150).
  Hosted spend counted atomically in Redis per month; 80% = alert,
  100% = `alert_and_human_fallback`. Lead is never rejected for
  budget (no missed enquiry); demo tokens get a monthly cap
  (`DEMO_MONTHLY_CAP`, default 3000) on top of the daily cap.
- Local `/reports/costs` now returns month spend, monthly budget,
  alert/exceeded, per-call cap, budget action.
- Honest limit: costs are estimates until provider invoices reconcile;
  provider-side hard cap still required on the client account.

## Voice tuning (repo agent)
- Greeting aligned: "Thanks for calling Famous Auto Glass. I'm an AI
  assistant. How can I help?"
- After-hours greeting wired by Toronto time (`select_greeting`:
  Mon–Sat 8–22, Sun 10–16 per RULES.md).
- Explicit prompt-injection paragraph, silence handling, 8-minute
  wrap-up in instructions; reply trim (max sentences/words) enforced
  in `guard_stream`; turn-handling fallback now logs loudly instead
  of silently dropping endpointing/preemptive tuning.
- Agent sends `duration_sec` so cost caps have real input.
- RULES.md recording contradiction fixed: recording OFF by default
  (founder ruling 2026-12-13), AI disclosure kept.

## Owner/customer upgrades
- Partial/dropped call saved with missing-field flags; quotation
  fields + masked VIN hosted; AI price/insurance/appointment promises
  rejected; false-duplicate claim release; hosted lead lifecycle
  PATCH with human quote + version guard; alert retry capped;
  login rate limit; honest lead counts.
- Admin owner-number tiles wired to real hosted leads (session
  required; no data = dash, never invented).

## Devil findings still open (honest)
- Live demo still talks to the builder agent, not repo `agent.py` —
  repo tuning reaches the caller only after builder sync or repo
  agent deploy. Founder retest gate remains.
- No mid-call hard timer inside the LiveKit session yet (caps are
  enforced at token/backend/demo level); silence timer, per-turn
  latency instrumentation, STT keyterms, TTS speed control not wired.
- Human transfer still unavailable (honest callback fallback only).

## BLOCKED external (unchanged)
Founder voice retest; client carrier/shop phone/voicemail-off/Canada
number on client ID/payment; WhatsApp auto-send; Vercel env secrets;
hosted Postgres/RLS + backup/restore; Sunday 10/11 + warranty;
360 test-call gate (0 run). Not safe for real customer calls yet.
