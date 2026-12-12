# API (Phase 3 — not built yet)
Business APIs: auth, customers, vehicles, calls, leads, quotes, jobs, notifications, audit.
Rules: voice agent writes ONLY via authorized backend actions here — never direct DB writes.
Current: `routing.js` = Twilio human-first 10s routing handlers (node --check pass, 9/9 Toronto boundary tests; backend hooks are stubs, clearly marked).
Stack decision pending architecture freeze: TypeScript; Cloudflare Workers for edge APIs, long-running voice jobs NOT here.
