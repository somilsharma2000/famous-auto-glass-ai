# Prompts 2–3 Features — Built + Proof (2026-12-13)

Separate departments, no mix-veg. Talk voice reliability remains P0 above all.

## Dept A — Financial controls
- Caps: `MAX_CALL_SEC` 600, `SILENCE_TIMEOUT_SEC` 20, `MAX_RETRIES` 5 (env-tunable).
- `assessCall()` flags over-duration/silence/retry, billable minutes capped,
  estimated cost stored per call (`duration_sec`, `est_cost_cents`, `cost_flags`).
- `GET /reports/costs`: total/today estimate, cost per lead/job, daily budget
  alert. **Estimate only** until provider invoice reconciliation; budget hit =
  alert + human fallback, never silent AI-off.
- Proof: `features.test.js` A + integration. NOT proven: provider-side budget
  cap, real invoice amounts, live call enforcement (agent must act on action).

## Dept B — Revenue recovery
- `GET /recovery/queue`: abandoned/partial, missed 30m, unassigned, callback
  due, unreachable, quote-no-reply 24h.
- `POST /leads/:id/callback` + `callback_at` on call intake (sets follow-up).
- `GET /reports/conversion`: leads→quoted→approved→jobs with %.
- Proof: features.test.js B + integration. NOT proven: alert delivery to
  technician, dashboard UI for queue (API only).

## Dept C — Intelligence basics
- Intent (quotation/callback/complaint/booking_request), urgency suggestion,
  knowledge-gap flag (price/hours/warranty questions AI must not invent),
  confidence from missing fields. Stored `knowledge_gap`; returned on intake.
- Suggestion only, technician-correctable, never verified fact.
- Proof: features.test.js C + integration. NOT proven: live-call accuracy,
  sentiment/language/repeat-caller (future).

## Devil check
- Cost could be gamed by missing duration → cost 0; mitigation: provider
  duration must be wired at telephony step (BLOCKED external).
- Knowledge-gap regex false positives possible → flag only, no auto-answer.
- Recovery queue is pull-only; push alert needs hosted scheduler (external).
- No new feature touches Talk voice path; regression suite green.
