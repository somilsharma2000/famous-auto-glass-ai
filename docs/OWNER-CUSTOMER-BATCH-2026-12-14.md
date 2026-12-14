# Owner + Customer Batch — 2026-12-14 (hosted backend)

Devil audit of the hosted (Vercel + Upstash) backend as owner and as
customer. Closable defects fixed with proof tests
(`tests/hosted-owner-customer.test.js`, full suite node 127 pass,
E2E 15/15, voice guards 15, QA 21).

## Fixed
1. **Partial/dropped call lost (customer + owner):** hosted `POST /api/calls`
   rejected any lead missing name/phone/glass with 422. Now every call is
   saved, `missing_fields`/`complete`/`callback_possible` flagged, phone
   normalized to +1. A dropped call is still an enquiry.
2. **Quotation fields lost hosted:** year/make/model/trim, VIN (validated,
   masked `…last4` in every response, bad VIN quarantined as
   `vin_status: unverified` + `vin_check`), ADAS/rain/heated/HUD tri-state,
   mobile service, nearest intersection, insurance, preferred timing,
   message consent, summary, call outcome now stored.
3. **AI promises:** insurance and appointment AI-promise flags rejected
   422, same as price.
4. **False duplicate:** if the lead write failed after the idempotency
   claim, retry reported "duplicate saved" for a lead that never landed.
   Claim is now released on failure; alert-record failure no longer loses
   the lead acknowledgement.
5. **No hosted lead lifecycle:** `PATCH /api/leads` with status transitions
   (NEW→CONTACTED→QUOTED→BOOKED→DONE/CANCELLED), human quote amount
   required for QUOTED, valid `booked_at` for BOOKED, assigned_to,
   follow_up_at, lost_reason, optimistic `version` guard (409 on clash).
6. **Alerts never retried:** `POST /api/alerts/retry` retries
   pending/failed, attempts capped at 5, no channel = honest no-op.
7. **Login guessing:** hosted login rate-limited (8 failures / 15 min per
   IP+username → 429). Honest limit: per serverless instance.
8. **Honest counts:** `GET /api/leads?limit=` returns `stored_window` and
   `capped` — the 500-lead Redis window is never presented as total.

## Still BLOCKED (external, unchanged)
- Founder voice retest (latency/feel gate).
- Env secrets on Vercel (`HOSTED_API_TOKEN`, `DASHBOARD_USERS_JSON`,
  `SESSION_SECRET`, `ALERT_WEBHOOK_URL`) — live health still reports
  `login_configured:false, hosted_api:false, alert_channel:false`, so
  hosted endpoints stay honestly closed until set.
- Client carrier/shop phone/Canada number on client ID/payment; routing
  proof matrix; WhatsApp auto-send (WABA); Sunday 10/11 + warranty.
- Redis ≠ Postgres/RLS: tenant isolation, backup/restore not proven.
  Lead window capped at 500 — Postgres remains the production path.
