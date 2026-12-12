# API (Phase 3 — local backend built, NOT hosted)

Node, zero dependencies. Storage: `node:sqlite` locally, mirroring
`database/schema.sql` (Postgres design for production, tenant_id + RLS-ready).

## Run locally
```
API_TOKEN=<your-token> node apps/api/server.js   # http://localhost:8787
node --test apps/api/server.test.js              # 10/10 pass (2026-12-13)
```
Server refuses to start without API_TOKEN. No token is stored in this repo.

## Endpoints (all except /health need `Authorization: Bearer <API_TOKEN>`)
- `GET /health` — public, reports mode: local
- `POST /calls` — create call + lead, idempotent by `provider_call_id`
  (duplicate webhook returns existing lead, never a second record).
  `price_promised_by_ai: true` is rejected 422 — AI can never promise price.
- `GET /leads?status=NEW` — technician card list
- `PATCH /leads/:id/status` — valid transitions only
  (NEW→CONTACTED→QUOTE_PENDING→QUOTE_SENT→APPROVED/DECLINED→CLOSED), else 409
- `POST /leads/:id/quote` — technician types only `price_cad` + `approved_by`;
  moves lead to QUOTE_SENT

## Honest limits
- Local only: not deployed, no hosted DB, no telephony/dashboard wiring yet.
- Notifications table records PENDING dashboard alerts; WhatsApp/email sending
  not built. Jobs table exists; job endpoints not built yet.
- Single shared bearer token (local dev); per-user login/roles come with hosting.
