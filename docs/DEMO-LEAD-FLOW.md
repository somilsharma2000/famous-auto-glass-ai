# Demo lead flow — Talk to AI → technician screen (batch 4)

## Honest storage evaluation (free, no card)
- **Vercel function disk / in-memory:** read-only + ephemeral per instance. A lead
  saved there can vanish or be invisible to the next request. NOT usable as storage.
- **Browser localStorage (built, works now):** same origin, so demo page save →
  technician screen on the **same phone/computer + browser** shows it. Free, no
  account. Limit: other devices/people do not see it.
- **Upstash Redis free / Vercel Marketplace KV (built, needs env):** REST API,
  free tier, no card (research 2026-12-13). Set `UPSTASH_REDIS_REST_URL` +
  `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL/TOKEN`) in Vercel and the same
  endpoint becomes cross-device. Provisioning needs a browser/account step —
  code cannot create the account by itself.
- **Neon Postgres free:** right for production leads later; heavier than needed
  for a 24h demo list.

## Flow built
1. Talk to AI (voice). Transcript segments captured in browser if sent.
2. End call → confirm-details form (visitor fixes anything; voice alone saves nothing).
3. Save → localStorage always + `POST /api/demo/leads`.
   Server without store env replies `saved:false, storage:"browser-only"` — never fakes.
4. Technician screen loads local + `GET /api/demo/leads`, DEMO card on top.
5. Privacy: made-up details only, no VIN/email accepted, labelled DEMO,
   auto-expire 24h, cap 50, rate-limited. Public demo list — never real customers.
