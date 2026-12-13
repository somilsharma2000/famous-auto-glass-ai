# Famous Auto Glass — Routing Logic

Demo v2, 2026-12-12. Code: `routing.js`. Status: NOT tested on a live
Twilio account yet. Rules: `../../docs/RULES.md`, `../../docs/MASTER-SPEC.md`.

## The rule in simple words

Customer dials the shop number (647-513-0423, number never changes).
Twilio is the front door. It checks Toronto time and decides:

| When (America/Toronto, DST aware) | What happens |
|---|---|
| Mon–Sat 8:00 AM – 10:00 PM | Shop phone rings first ~10s → human answers: done, AI never joins. No answer / busy / failed: AI answers (greeting at ~11–15s, founder-accepted) |
| Sun 10:00 AM – 4:00 PM | Same human-first rule |
| All other times | AI answers straight away (after-hours greeting) |
| AI leg fails | Sorry message to caller + partial lead saved + team alerted for missed-call follow-up. Never silence, never a lost customer |

Boundaries: start inclusive, end exclusive. 10:00 PM sharp = after hours.
Sunday 4:00 PM sharp = after hours. Holidays: not yet defined — client
must confirm; until then the weekly rule applies every week.

## Flow

```
Customer dials shop number
        |
Twilio POST /voice/incoming
        |
  Shop hours? ---- no ----> Dial AI (SIP, context=after_hours)
        | yes                     |
  Dial shop phone (~10s)    AI result?
        |                     completed -> end
  Human result?               failed -> partial lead + team alert
   completed -> human talk              + sorry message
   no-answer/busy/failed
        |
  Dial AI (SIP, context=daytime_overflow) -> same AI result handling
```

Call lifecycle recorded at every step: INITIATED → RINGING_HUMAN →
HUMAN_ANSWERED / AI_ANSWERED → COMPLETED / FAILED (plus TRANSFERRED /
DISCONNECTED when those paths are wired). UTC stored, Toronto displayed.
Webhooks must be idempotent, keyed by Twilio CallSid — Twilio can retry
and deliver out of order.

## The +5 second trap (tuning, honest)

Twilio `<Dial timeout="N">` adds roughly a 5-second buffer, so
`timeout="10"` can ring ~15 seconds before no-answer fires. The code
therefore defaults to `timeout="5"` (rings ~10s) via `DIAL_TIMEOUT_SECONDS`.
Configured timeout ≠ exact result: mobile paging and carrier behaviour
add variance. Tune on the test number with a stopwatch, then on the real
shop phone. Founder accepted AI greeting at 11–15s, so this is workable,
but the measured number is the only truth.

## Voicemail race — the biggest routing risk

If the shop phone's voicemail picks up, Twilio sees "completed" and the
AI never gets the call. Code cannot reliably detect a voicemail greeting.
**Setup rule: shop phone voicemail OFF, call-screening/press-1 OFF.**
Verify with real test calls (phone in pocket, phone busy, phone off,
phone out of coverage) before go-live. A backup technician number is
still needed from the client.

## Urgent + partial lead (master-spec alignment)

- Routing records outcomes; urgency classification happens in the
  conversation (Normal / High / Accident-related / Critical-safety).
- For urgent classes the backend saves the partial lead immediately and
  notifies the team **in parallel** while the AI keeps talking.
- If the AI leg itself fails, routing saves a partial lead (caller
  number minimum) and alerts the team — missed-call follow-up task.
- "Urgent" alone is never critical; injury/danger → "call 911 now"
  immediately (agent prompt Rule 8).

## Recording

OFF by default. Routing does not record. Greeting must not mention
recording unless recording is enabled and approved (purpose, notice,
consent, retention), in which case the approved notice is passed as
`{{recording_notice}}` to the agent.

## Env vars (no secrets in code)

| Var | Meaning |
|---|---|
| `SHOP_PHONE_NUMBER` | E.164 phone that rings first |
| `AI_SIP_URI` | SIP URI of the chosen voice platform (ElevenLabs Agents primary candidate / Vapi fallback; verify Punjabi day 1) |
| `PUBLIC_BASE_URL` | Public https base of this server |
| `DIAL_TIMEOUT_SECONDS` | Dial timeout, default 5 (see trap above) |
| `TWILIO_AUTH_TOKEN` | For Twilio signature verification middleware (required in production) |

## What still needs a live account to prove

1. Twilio account + test number: real ring timing, buffer measurement.
2. Voice platform account: SIP connection, context passing
   (`daytime_overflow` vs `after_hours`), Punjabi female voice quality.
3. Real shop phone: voicemail race, busy/off/out-of-coverage behaviour.
4. Carrier of 647-513-0423: porting/forwarding compatibility (blocker
   for production routing until known).
5. Backend hooks in `routing.js` are logging stubs — partial-lead save
   and team notify are NOT wired yet and must not be claimed working.
