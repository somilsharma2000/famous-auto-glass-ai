# Dashboard (Phase 5 — demo live, real data not wired)
`index.html` = technician demo screen "Today's calls" (sample data labelled demo), live at https://famous-auto-glass-ai.vercel.app
No CRM jargon. Cards: Call customer / See details / Send quotation (types only price) / Job booked / Done.
Next: Next.js app, real auth, real lead data, mobile+desktop critical flows tested.

## API mode (local, wired 2026-12-13)
Default (no params) = sample demo, labelled. Real local leads:
1. `API_TOKEN=dev-token node apps/api/server.js` (port 8787)
2. Open `index.html?api=http://localhost:8787&token=dev-token`
Cards render from GET /leads; Call customer = tel: link + CONTACTED; Send quotation = POST quote (technician price, insurance message still has no price); status steps PATCH. Backend unreachable = falls back to labelled sample demo. Token in URL is local-dev only — never use for production auth.

## Client demo page (2026-12-13)
`demo.html` + `demo.js` = plain-English client demo: how human-first routing
works, Talk to AI button, sample call, sample request card, never-promise
rules. Link after deploy: https://famous-auto-glass-ai.vercel.app/demo
(also works at /apps/web/demo.html). Serve repo root locally, not file://
(absolute /apps/web/ paths).
- No config = honest "Live voice is not switched on yet" + sample call.
  The page never fakes a live agent; "AI joined" shows only when a real
  remote participant/track arrives, with a not-joined warning after 30s.
- Switch live voice on: copy `demo-config.example.js` to `demo-config.js`
  with ONE of: LiveKit development token server ID (`sandboxId`, demo only,
  disable/rotate after) or our `tokenEndpoint` (POST {room_name,
  participant_name} -> {serverUrl, participantToken}; secret stays server-side).
  Coordinator testing without a file: `demo.html?sandboxId=<id>` or
  `?tokenEndpoint=<https-url>`. Secrets in URL are refused by the page.
- Live voice also needs the agent actually running/deployed
  (`apps/voice-agent/agent.py`, LiveKit + provider keys in ITS env) —
  config on this page alone does not create an agent.
- Tests: `node --test apps/web/demo.test.js` (not yet wired into CI/package.json).
