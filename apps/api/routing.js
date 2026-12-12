'use strict';
/**
 * Famous Auto Glass — call routing (Twilio webhook logic)
 * Demo v2, 2026-12-12. NOT tested on a live Twilio account yet.
 *
 * What this does, in simple words:
 *   Customer calls the shop number. This code decides:
 *   - Shop hours  -> ring the shop phone first (~10 seconds).
 *                    Human answers  -> talk to human, AI never joins.
 *                    No answer/busy -> hand the call to the AI.
 *   - After hours -> AI answers straight away.
 *   - If the AI leg fails -> caller hears a short sorry message,
 *     we save a partial lead and alert the team (missed-call follow-up).
 *
 * Recording is OFF by default (master spec). Nothing here records calls.
 * Urgent leads: partial lead is saved + team notified in parallel by the
 * backend (see notifyTeam / savePartialLead hooks) — routing only records
 * the real call outcome.
 *
 * Env vars (no secrets in code):
 *   SHOP_PHONE_NUMBER      E.164, phone that rings first, e.g. +16475550123
 *   AI_SIP_URI             SIP URI of the voice AI, e.g. sip:agent@sip.example.com
 *   PUBLIC_BASE_URL        https base URL of this server, no trailing slash
 *   HUMAN_RING_SECONDS     optional, default 10 (see buffer note below)
 *   TWILIO_AUTH_TOKEN      used by your framework to verify Twilio signature
 *
 * THE +5 SECOND TRAP: Twilio <Dial timeout="N"> adds about a 5 second
 * buffer, so timeout=10 can ring ~15 seconds before no-answer fires.
 * Founder accepted AI greeting at 11-15s, so start with timeout=5
 * (rings ~10s) and TUNE on the real test number with a stopwatch.
 * Configured timeout is not the exact result — carrier behaviour varies.
 */

const TIMEZONE = 'America/Toronto'; // DST handled by Intl, do not hardcode offsets

const SHOP_PHONE = process.env.SHOP_PHONE_NUMBER || '';
const AI_SIP_URI = process.env.AI_SIP_URI || '';
const BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
// Human ring target ~10s. Twilio adds ~5s buffer, so default dial timeout 5.
const HUMAN_DIAL_TIMEOUT = clampInt(process.env.HUMAN_RING_SECONDS, 5, 5, 25);

/** Small helper: read an integer env var safely. */
function clampInt(value, fallback, min, max) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Escape text for safe use inside TwiML/XML. */
function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Current day/time in Toronto, whatever timezone the server runs in.
 * Returns { day: 0=Sunday..6=Saturday, minutes: minutes since midnight }.
 */
function torontoNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = days[get('weekday')];
  const minutes = parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10);
  return { day, minutes };
}

/**
 * Shop-hours rule (founder-locked):
 *   Mon-Sat 08:00-22:00, Sun 10:00-16:00 -> human first, then AI.
 *   Outside those hours -> AI answers directly.
 * Boundary: start inclusive, end exclusive (22:00 sharp = after hours).
 */
function isShopHours(date = new Date()) {
  const { day, minutes } = torontoNow(date);
  if (day === 0) return minutes >= 10 * 60 && minutes < 16 * 60; // Sunday
  return minutes >= 8 * 60 && minutes < 22 * 60; // Mon-Sat
}

/** TwiML: hand the caller to the AI over SIP, with a failure fallback. */
function twimlToAi(context) {
  // context: 'daytime_overflow' | 'after_hours' — passed to the agent so
  // the greeting matches (team busy vs shop closed). How the voice
  // platform reads it (SIP header / query) must be verified per platform.
  const sipUri = AI_SIP_URI.includes('?')
    ? `${AI_SIP_URI}&context=${context}`
    : `${AI_SIP_URI}?context=${context}`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    // If the AI leg ends/fails, Twilio posts the result to /voice/ai-result.
    `  <Dial action="${BASE_URL}/voice/ai-result" method="POST" timeout="20">`,
    `    <Sip>${xmlEscape(sipUri)}</Sip>`,
    '  </Dial>',
    '</Response>',
  ].join('\n');
}

/** TwiML: ring the shop phone first; result posts to /voice/human-result. */
function twimlRingHuman() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Dial action="${BASE_URL}/voice/human-result" method="POST" timeout="${HUMAN_DIAL_TIMEOUT}">`,
    `    <Number>${xmlEscape(SHOP_PHONE)}</Number>`,
    '  </Dial>',
    '</Response>',
  ].join('\n');
}

/** TwiML: last-resort sorry message. Never leave a caller in silence. */
function twimlSorry() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    '  <Say voice="Polly.Joanna">Sorry, we could not connect your call right now. ' +
      'We have your number and the Famous Auto Glass team will call you back. ' +
      'If anyone is injured or in danger, please call 9 1 1. Thank you.</Say>',
    '  <Hangup/>',
    '</Response>',
  ].join('\n');
}

/**
 * POST /voice/incoming — Twilio calls this when a customer dials the number.
 * req.body: Twilio fields (From, To, CallSid, ...). Verify the Twilio
 * signature in your framework middleware before trusting this body.
 */
function handleIncomingCall(req, res) {
  if (!SHOP_PHONE || !AI_SIP_URI || !BASE_URL) {
    // Misconfigured: fail safe with a message, never a dead line.
    console.error('Routing env vars missing: SHOP_PHONE_NUMBER / AI_SIP_URI / PUBLIC_BASE_URL');
    return res.type('text/xml').send(twimlSorry());
  }
  recordCallOutcome(req.body, 'INITIATED');
  if (isShopHours()) {
    recordCallOutcome(req.body, 'RINGING_HUMAN');
    return res.type('text/xml').send(twimlRingHuman());
  }
  recordCallOutcome(req.body, 'AI_ANSWERED', { context: 'after_hours' });
  return res.type('text/xml').send(twimlToAi('after_hours'));
}

/**
 * POST /voice/human-result — result of ringing the shop phone.
 * DialCallStatus: completed | no-answer | busy | failed | canceled
 * IMPORTANT voicemail race: if the shop phone's voicemail picks up,
 * Twilio reports "completed" and the AI never gets the call.
 * Shop phone voicemail MUST stay off. This is a setup rule, code cannot
 * reliably detect a voicemail greeting.
 */
function handleHumanResult(req, res) {
  const status = String(req.body.DialCallStatus || '').toLowerCase();
  if (status === 'completed') {
    recordCallOutcome(req.body, 'HUMAN_ANSWERED');
    return res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  }
  // no-answer / busy / failed / canceled -> AI takes it (daytime overflow).
  recordCallOutcome(req.body, 'AI_ANSWERED', { context: 'daytime_overflow', humanResult: status });
  return res.type('text/xml').send(twimlToAi('daytime_overflow'));
}

/**
 * POST /voice/ai-result — result of the AI leg.
 * If the AI call completed normally, just end. If it failed / no-answer /
 * busy, save a partial lead (caller number at minimum), alert the team for
 * missed-call follow-up, and play the sorry message.
 */
async function handleAiResult(req, res) {
  const status = String(req.body.DialCallStatus || '').toLowerCase();
  if (status === 'completed') {
    recordCallOutcome(req.body, 'COMPLETED');
    return res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  }
  recordCallOutcome(req.body, 'FAILED', { aiResult: status });
  // Partial lead + parallel team alert. A dropped/failed AI call must
  // never lose the customer.
  await Promise.allSettled([
    savePartialLead(req.body, 'ai_leg_failed'),
    notifyTeam(req.body, 'missed_call_ai_failed'),
  ]);
  return res.type('text/xml').send(twimlSorry());
}

/* ------------------------------------------------------------------ */
/* Backend hooks — wire these to the real backend. Demo stubs only:    */
/* they log, they do NOT claim a lead was saved or a team notified.    */
/* Production: idempotent writes keyed by Twilio CallSid, outbox       */
/* notifications with retries, PII-safe logs.                          */
/* ------------------------------------------------------------------ */

function recordCallOutcome(body, outcome, extra = {}) {
  // TODO(backend): persist call lifecycle
  // INITIATED/RINGING_HUMAN/HUMAN_ANSWERED/AI_ANSWERED/TRANSFERRED/
  // COMPLETED/DISCONNECTED/FAILED, UTC stored, Toronto displayed.
  console.log(JSON.stringify({ callSid: body.CallSid || null, outcome, ...extra }));
}

async function savePartialLead(body, reason) {
  // TODO(backend): upsert partial lead by CallSid with caller number,
  // status NEW (or NEEDS_REVIEW), source 'voice', reason. Idempotent.
  console.log(JSON.stringify({ partialLead: body.From || null, reason }));
}

async function notifyTeam(body, kind) {
  // TODO(backend): WhatsApp/email alert via outbox with retry + recorded
  // outcome. No VIN/personal detail in WhatsApp — alert + link only.
  console.log(JSON.stringify({ notify: kind, from: body.From || null }));
}

/* Express wiring example (uncomment in the real server):
const express = require('express');
const app = express();
app.use(express.urlencoded({ extended: false }));
// app.use(verifyTwilioSignature(process.env.TWILIO_AUTH_TOKEN)); // required
app.post('/voice/incoming', handleIncomingCall);
app.post('/voice/human-result', handleHumanResult);
app.post('/voice/ai-result', handleAiResult);
app.listen(process.env.PORT || 3000);
*/

module.exports = {
  isShopHours,
  torontoNow,
  handleIncomingCall,
  handleHumanResult,
  handleAiResult,
  twimlRingHuman,
  twimlToAi,
  twimlSorry,
};
