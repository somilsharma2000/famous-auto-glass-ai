# Owner-Audit Fixes — research + best possible solutions (2026-12-14)

## 1. Voice latency 6–7s (REJECT reason)
Research: latency = transport + transcription + endpointing + model + voice.
LiveKit turn tuning: endpointing min/max delay, preemptive generation/TTS,
interruption thresholds (docs.livekit.io/agents/logic/turns/tuning/).
Already applied: greeting-first, no "Got it" opener, short replies, faster
model in builder, endpointing 0.3/2.5s + preemptive TTS in repo agent.
NEW: browser now measures tap→token→agent-join→agent-audio
(`window.__fagLatency`, console `[voice-latency]`) so the slow stage is
proven, not guessed. Target p50 ≤1.5s, p95 ≤2.5s mouth-to-ear.
BLOCKED: founder retest on real device; builder exposes no numeric
endpointing knobs, so repo agent deploy is the path if delay persists.

## 2. Routing proof plan (human-first, voicemail race)
Best possible: conditional call forwarding (no-answer + busy + unreachable)
from shop number to AI number; carrier voicemail MUST be off — Canadian
carriers (Rogers/Fido/Vidéotron) conditional forwarding does not work while
voicemail is active. After hours: unconditional forwarding or AI direct.
Proof matrix before live (each ×3, timed): human answers <10s; no-answer →
AI 11–15s; busy → AI; phone off → AI; voicemail never answers; caller ID
preserved; Sunday/holiday hours; DST change; rollback = forwarding off.
BLOCKED: client carrier, first-ring shop phone, Canada AI number on
client ID/payment. No proof = no live claim.

## 3. Alerts
Outbox + scheduler + backoff existed. NEW `GET /alerts/status`
(reports.view): pending/sent/failed counts + oldest pending, no PII.
Pending is never reported as delivered. Email sends only when
RESEND/EMAIL_FROM/ALERT_EMAIL_TO configured. WhatsApp auto-send BLOCKED
client WABA/payment; one-click ready-to-send works today.

## 4. Dashboard real data path
Path exists: voice/form → POST /calls (idempotent) → lead → GET /leads →
technician screen; demo requests via shared store on same link.
Example cards remain only when no API data — never mixed silently.
BLOCKED: hosted backend/Postgres so real calls populate it 24/7.

## 5. Admin login
Server login existed (scrypt + HMAC session, rate-limited) but admin page
never used it. NEW: admin gate appears only when `/health` reports
`login_configured`, posts to `/auth/login`, shares `fag_session` with
dashboard. Static preview stays open with honest device-local notes —
settings server-sync still BLOCKED hosted backend.

## Verdict
Closable fixed with proof tests. Owner still would NOT go live until:
founder voice retest pass + routing matrix proof + hosted backend +
client Sunday/warranty confirmations.
