# Web — one link, three screens
Live: https://famous-auto-glass-ai-gamma.vercel.app/
- `/` Talk to AI (`demo.html` + `demo.js`) — simple Talk screen, mic,
  timeout + Try again (never infinite spin), confirm-request form.
- `/dashboard` Technician screen (`index.html`) — Today's calls,
  pipeline New/Quoted/Booked/Done, search, one next step per card.
- `/admin` Admin (`admin.html`) — Overview, Business settings, Team &
  permissions, Reports, Connections (honest status), Knowledge & rules,
  Privacy & safety. Settings device-local; admin login not yet built.
No "demo/sample" wording on client-facing screens. Provider hidden.
Voice token: own `POST /api/demo/token` (server env only, no secrets
in browser). Tests: `node --test apps/web/demo.test.js` (wired in
root `npm test`).
