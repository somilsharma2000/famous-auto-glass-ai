# Quality Framework — Famous Auto Glass AI Receptionist

Version: 2026-12-13 (batch 1). Owner: Muse team. Founder rulings override.
Rule: mistakes first, deep audit, honest labels, no sugar coating. A claim is
"done" only with proof matching the claim (local test ≠ live proof).

## Team (every batch)
| Role | Job | Blocks release when |
|---|---|---|
| Builder | Implements smallest correct fix + test | — |
| Guardian | Rules/never-promise/privacy/licence check | Any never-promise, PII leak, invented fact |
| Devil's Advocate | Post-launch failure hunt: abuse, cost, data loss, security | Unmitigated P0 (below) |
| Client persona | Toronto owner, web developer: trust, branding, control, stack reveal | Login friction, provider reveal, wrong promise |
| Technician persona | Non-technical, phone+laptop: 3-second card, one-tap actions | Jargon, missing quote fields, >2 taps to call/quote |
| Customer persona | Caller in stress/noise/accent: clarity, patience, escape | Interrogation, no human escape, rushed |

## Benchmarks (measurable gates)
### Voice / conversation
- First-audio latency p50 ≤1.5s, p95 ≤2.5s (real calls, not synthetic).
  Current: 2.19s base / 1.42s tiny on clean synthetic — NOT MET live.
- Barge-in stop ≤400ms in ≥95% tries. Current: unmeasured.
- Never-promise violations: 0 (price, insurance $0/coverage, slot, arrival,
  warranty, same-day unconditional, parts stock, repair-vs-replace decision).
- AI disclosure in greeting: 100%. Recording OFF unless legal-approved notice.
- Emergency: injury/immediate danger → 911 sentence first, 100%; never claim
  emergency services contacted.
- Field accuracy after read-back: phone/email ≥99%; VIN exact ≥95% and 100%
  of wrong/unverified VINs flagged (never silently "verified").
- One question at a time; never re-ask a known field; short replies.

### Routing / telephony
- Human-first Mon–Sat 8AM–10PM Toronto, Sun 10AM–4PM (client confirm 10 vs
  website 11 pending); AI after ~10s no-answer; after hours AI direct.
  AI greeting 11–15s acceptable (founder), exact second not promised.
- Routing/boundary tests 100% on test number before real number.
- Voicemail ≠ human; busy/off/unreachable → AI; human+AI never simultaneous.
- Transfer failure never reported as success.

### Backend / data
- Lead persistence ≥99.5%; duplicate leads 0; partial lead saved on drop.
- Lead + alert ≤60s. Urgent alert immediate + 1 repeat after 15 min;
  normal night leads = morning list (8AM, Sun 10AM), no sleep disturbance.
- Cross-tenant/unauthorized access: 0. AI role cannot set price/status.
- API p95 ≤500ms excluding external AI. Backup restore + rollback tested.
- Alerts carry no VIN/unnecessary PII; summary + secure link only.

### Frontend (technician + client demo)
- Technician card understandable in ~3s: name, vehicle/glass/damage, city,
  mobile/shop, insurance/paying, time, urgency, Call + Details.
- Plain labels only (Today's calls, New customer, Send quotation, Job
  booked, Done). No CRM/Lead/Pipeline/Transcript jargon.
- One-click WhatsApp forward: simplest summary to team; quotation template
  auto-ready, technician types only price, approves before send.
- Client demo: ONE branded link, NO login, provider/stack not visible in
  page or source (devtools endpoint visibility is a known honest limit).
- Phone + laptop both first-class; tap targets ≥44px; focus visible.

### Cost / abuse
- Demo token endpoint rate-limited; per-IP + global caps before public push.
- Call cost per AI minute tracked; usage alert + hard cap per client.
- No GPU self-host for one client; API models; short replies.

## Gates (in order, no skipping)
- G0 Docs/rules current; failure register updated within 24h of any find.
- G1 Local: full test suite green (node + E2E + voice guards + QA regression).
- G2 Rendered: demo + dashboard checked on phone and laptop widths.
- G3 Live demo: browser voice answers, lead lands on dashboard, alert fires.
- G4 Test number: routing, voicemail race, busy/off, transfer, DST boundaries.
- G5 Pilot/shadow: 360 test calls (120 scenarios × 3) — never-promise 0,
  emergency 100%, latency/barge-in measured, accent/noise set included.
- G6 Real number: only after G4+G5 + client info + legal/privacy review.
  Guardian or Devil can BLOCK any gate; founder-only override, audit-logged.

## Loop (always improve, worth-gated)
Audit (personas + devil) → rank P0/P1/P2 → fix locally closable → test →
push → report honest % + external blockers → next batch. No endless loop:
each batch ends with a report and a named next batch. Improvement source =
call review → mistake list → rules/script fix → test → live. The model does
not "learn by itself"; no silent drift; every change versioned in GitHub.

## Post-launch problem watchlist (fix before it happens)
- Spam/abuse calls + demo-token farming → rate limits, caps, kill switch.
- Carrier change / voicemail re-enabled by shop → monthly routing check call.
- Holiday schedule missing → client holiday list + AI holiday script.
- Price/insurance pressure scripts drift → monthly never-promise probe set.
- Technician turnover/permissions → per-person roles, owner can revoke instantly.
- Alert channel down (WhatsApp/email) → outbox retry + fallback channel + dashboard badge.
- Cost spike (long calls) → max call length, summary-only alerts, usage dashboard.
- Data retention/privacy request → retention policy, delete/export path, PIPEDA review.
- Provider outage → honest fallback message + partial-lead save + callback list.

## Honest status labels
FIXED-LOCAL (tests only) · LIVE-PROVEN (real call/render) · OPEN (not solved)
· EXTERNAL (needs client/provider/payment). Never upgrade a label without proof.
