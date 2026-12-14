# HOSTING — free demo path (Vercel + Neon), honest limits

English only this phase (founder ruling 2026-12-13).

## Demo stack (no card / no KYC / no founder money)
1. **Dashboard**: Vercel static (`vercel.json` → `apps/web/index.html`).
   Hobby = non-commercial; production/client use needs paid plan or move.
2. **API**: `npm start` (Node ≥22, zero deps) on any host with persistent disk
   for SQLite demo. Vercel serverless filesystem is ephemeral — SQLite there
   loses data; do NOT host API+SQLite on Vercel for real leads.
3. **Postgres**: Neon free (no card). Apply `database/schema.sql`, set
   `DATABASE_URL`. API Postgres driver wiring is the next hosting step —
   until then hosted DB is schema-ready, not API-connected. RLS must be
   tested on the real instance before any real customer data.
4. **Voice**: LiveKit Cloud free Build (browser demo + free US number).
   Agent: `pip install -r apps/voice-agent/requirements.txt`, env from
   `apps/voice-agent/.env.example`, run `python apps/voice-agent/agent.py`.
5. **Email alerts/quotes**: Resend free; set `RESEND_API_KEY`,
   `ALERT_EMAIL_TO`, `EMAIL_FROM`, then `POST /outbox/process` (owner) on a
   schedule/cron. No keys = nothing sent, rows stay PENDING (honest).
6. **Dashboard login**: `node apps/api/hash-password.js '<pw>'` →
   `DASHBOARD_USERS_JSON` + `SESSION_SECRET`. Open dashboard with
   `?api=https://your-api` and log in (no token in URL).

## Production (client pays on his ID)
Canada number (Telnyx Verified / VoIP.ms), WhatsApp Business, carrier
forwarding + voicemail off, paid hosting, legal/privacy review,
360-call gate. See PROJECT-STATUS.md.

## Batch 2026-12-13 Team 2 (wiring audit)
- API Docker image: `Dockerfile` (node:22-alpine, non-root, /data volume,
  healthcheck). Any Docker host; mount persistent disk at /data or SQLite
  leads die on redeploy. Set env from `.env.example` (now committable —
  gitignore exception added; real `.env` still ignored).
- Neon schema: `DATABASE_URL=... sh database/apply-neon.sh` (idempotent,
  verifies tables + RLS flags). Schema bugs fixed: missing
  `jobs.assigned_user_id` column (uuid), quotes delivery columns.
  Still NOT API-connected: no Postgres driver in code yet.
- `GET /health` now reports mode/storage/recording/login/email configured
  (booleans only, no secrets) for demo proof.
- Dashboard: login session only (URL token removed); open
  `?api=https://your-api` on the Vercel dashboard, set API
  `ALLOWED_ORIGIN` to the dashboard origin in production.
- Voice `save_lead`: unique call id per room (repeat caller = new lead),
  full enquiry fields, non-blocking POST, honest not-saved reply,
  never-promise guard on spoken output (sentence-buffered tts_node).
  LiveKit session still unproven — needs keys + live call.

## Reality batch 2026-12-14 — hosted serverless backend
Live proof before batch: `/api/health` ok (deploy 7171a47),
`/api/demo/leads` storage=shared-demo-store — Upstash env IS live on Vercel.
NEW serverless endpoints (same free store): `POST /api/calls`
(idempotent, bearer HOSTED_API_TOKEN or session, price-promise rejected),
`GET /api/leads` (login required), `POST /api/auth/login`
(DASHBOARD_USERS_JSON + SESSION_SECRET), `GET /api/alerts/status`.
Alert delivery: pending unless ALERT_WEBHOOK_URL configured — pending is
never called delivered. Devil: Redis != Postgres/RLS; tenant isolation,
backup/restore, real alert channel, env secrets in Vercel and founder
voice retest remain BLOCKED external. No env = honest 503.
