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
