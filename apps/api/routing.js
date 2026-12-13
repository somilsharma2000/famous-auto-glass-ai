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
 *   DIAL_TIMEOUT_SECONDS   optional, default 5. This is the Twilio <Dial>
 *                          timeout value, NOT the ring seconds the caller
 *                          hears: timeout=5 rings ~10s (buffer note below).
 *                          Setting 10 rings ~15s. (Renamed from
 *                          HUMAN_RING_SECONDS — P0 audit, name was a trap.)
 *   HUMAN_SCREENING        'press1' = whisper press-1 before human leg
 *                          connects (voicemail cannot press 1). Default off:
 *                          shop voicemail MUST be off, and DialCallStatus
 *                          'completed' alone is NOT proof a human answered.
 *   API_URL / API_TOKEN    backend base + bearer (role ai). If set,
 *                          partial leads are really saved via POST /calls;
 *                          if unset/failing, caller is NOT promised callback.
 *   TWILIO_AUTH_TOKEN      used by your framework to verify Twilio signature
 *
 * THE +5 SECOND TRAP: Twilio <Dial timeout="N"> adds about a 5 second
 * buffer, so timeout=10 can ring ~15 seconds before no-answer fires.
 * Founder accepted AI greeting at 11-15s, so start with timeout=5
 * (rings ~10s) and TUNE on the real test number with a stopwatch.
 * Configured timeout is not the exact result — carrier behaviour varies.
 */

const TIMEZONE = 'America/Toronto'; // DST handled by Intl, do not hardcode offsets

// Config read per-call so tests/ops can change env without code edits.
function config() {
  return {
    shopPhone: process.env.SHOP_PHONE_NUMBER || '',
    aiSipUri: process.env.AI_SIP_URI || '',
    baseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, ''),
    // Human ring target ~10s. Twilio adds ~5s buffer, so default dial timeout 5.
    dialTimeoutSeconds: clampInt(process.env.DIAL_TIMEOUT_SECONDS, 5, 5, 25),
    screening: (process.env.HUMAN_SCREENING || '').toLowerCase() === 'press1',
    apiUrl: (process.env.API_URL || '').replace(/\/$/, ''),
    apiToken: process.env.API_TOKEN || '',
  };
}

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
  const { aiSipUri, baseUrl } = config();
  const sipUri = aiSipUri.includes('?')
    ? `${aiSipUri}&context=${context}`
    : `${aiSipUri}?context=${context}`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    // If the AI leg ends/fails, Twilio posts the result to /voice/ai-result.
    `  <Dial action="${baseUrl}/voice/ai-result" method="POST" timeout="20">`,
    `    <Sip>${xmlEscape(sipUri)}</Sip>`,
    '  </Dial>',
    '</Response>',
  ].join('\n');
}

/** TwiML: ring the shop phone first; result posts to /voice/human-result. */
function twimlRingHuman() {
  const c = config();
  // press-1 screening: whisper plays to the ANSWERING leg only; voicemail
  // cannot press 1, so its leg drops and Dial reports no-answer -> AI.
  // AMD (machineDetection) is the alternative; verify on real carrier.
  const numberAttrs = c.screening ? ` url="${c.baseUrl}/voice/human-screen"` : '';
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Dial action="${c.baseUrl}/voice/human-result" method="POST" timeout="${c.dialTimeoutSeconds}">`,
    `    <Number${numberAttrs}>${xmlEscape(c.shopPhone)}</Number>`,
    '  </Dial>',
    '</Response>',
  ].join('\n');
}

/** Whisper to answering leg: press 1 to accept. No digit = leg hangs up. */
function twimlHumanScreen() {
  const c = config();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Gather numDigits="1" timeout="6" action="${c.baseUrl}/voice/human-screen-result" method="POST">`,
    '    <Say voice="Polly.Joanna">Famous Auto Glass customer call. Press 1 to accept.</Say>',
    '  </Gather>',
    '  <Hangup/>',
    '</Response>',
  ].join('\n');
}
function handleHumanScreen(req, res) {
  return res.type('text/xml').send(twimlHumanScreen());
}
function handleHumanScreenResult(req, res) {
  const accepted = String(req.body.Digits || '') === '1';
  recordCallOutcome(req.body, accepted ? 'HUMAN_SCREEN_PASSED' : 'HUMAN_SCREEN_FAILED');
  // Empty Response = connect the legs. Hangup = drop this leg only,
  // Dial then reports no-answer and caller goes to AI.
  return res.type('text/xml').send(accepted
    ? '<?xml version="1.0" encoding="UTF-8"?><Response/>'
    : '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
}

/** TwiML: last-resort sorry message. Never leave a caller in silence. */
function twimlSorry(leadSaved) {
  // Promise a callback ONLY if the lead was really saved (P0 audit:
  // false confirmation). Otherwise be honest + give the shop number.
  const msg = leadSaved
    ? 'Sorry, we could not connect your call right now. We have your number ' +
      'and the Famous Auto Glass team will call you back. '
    : 'Sorry, we could not connect your call right now, and we could not ' +
      'save your number. Please call us again at 6 4 7, 5 1 3, 0 4 2 3. ';
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Say voice="Polly.Joanna">${msg}` +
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
  const c = config();
  if (!c.shopPhone || !c.aiSipUri || !c.baseUrl) {
    // Misconfigured: fail safe with a message, never a dead line.
    // Nothing was saved, so no callback promise.
    console.error('Routing env vars missing: SHOP_PHONE_NUMBER / AI_SIP_URI / PUBLIC_BASE_URL');
    return res.type('text/xml').send(twimlSorry(false));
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
  const c = config();
  if (!c.aiSipUri || !c.baseUrl) return res.type('text/xml').send(twimlSorry(false));
  const status = String(req.body.DialCallStatus || '').toLowerCase();
  const answeredBy = String(req.body.AnsweredBy || '').toLowerCase();
  // AMD said machine = voicemail answered, NOT a human -> AI takes caller.
  if (answeredBy.startsWith('machine')) {
    recordCallOutcome(req.body, 'VOICEMAIL_DETECTED', { answeredBy });
    return res.type('text/xml').send(twimlToAi('daytime_overflow'));
  }
  if (status === 'completed') {
    // 'completed' alone does NOT prove a human: voicemail also completes.
    // Only press-1 screening (or AMD human) verifies. Record honestly.
    const verified = config().screening || answeredBy === 'human';
    recordCallOutcome(req.body, verified ? 'HUMAN_ANSWERED' : 'ANSWERED_UNVERIFIED');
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
  const duration = parseInt(req.body.DialCallDuration || '', 10);
  if (status === 'completed' && Number.isFinite(duration) && duration < 10) {
    // Caller dropped within seconds: no details could be collected.
    // Save partial lead (number only) so the customer is not lost.
    recordCallOutcome(req.body, 'DROPPED_EARLY', { duration });
    await Promise.allSettled([savePartialLead(req.body, 'caller_dropped_early'),
      notifyTeam(req.body, 'missed_call_dropped_early')]);
    return res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  }
  if (status === 'completed') {
    recordCallOutcome(req.body, 'COMPLETED');
    return res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
  }
  recordCallOutcome(req.body, 'FAILED', { aiResult: status });
  // Partial lead + parallel team alert. A dropped/failed AI call must
  // never lose the customer.
  const [saved] = await Promise.allSettled([
    savePartialLead(req.body, 'ai_leg_failed'),
    notifyTeam(req.body, 'missed_call_ai_failed'),
  ]);
  const leadSaved = saved.status === 'fulfilled' && saved.value === true;
  return res.type('text/xml').send(twimlSorry(leadSaved));
}

/* ------------------------------------------------------------------ */
/* Backend hooks: partial lead really saved via POST /calls when       */
/* API_URL/API_TOKEN set; notification delivery worker not built yet.  */
/* ------------------------------------------------------------------ */

let outcomeRecorder = null;
function setOutcomeRecorder(fn) { outcomeRecorder = fn; }
function recordCallOutcome(body, outcome, extra = {}) {
  // Persisted via server audit_log when mounted; console otherwise.
  if (outcomeRecorder) { try { outcomeRecorder(body, outcome, extra); } catch {} }
  console.log(JSON.stringify({ callSid: body.CallSid || null, outcome, ...extra }));
}

let partialLeadSaver = null;
function setPartialLeadSaver(fn) { partialLeadSaver = fn; }
async function savePartialLead(body, reason) {
  // Same-process saver first (server injects direct DB save — no loopback
  // HTTP needed, so a dropped call cannot be lost to missing API_URL).
  if (partialLeadSaver && body.CallSid && body.From) {
    try { return !!(await partialLeadSaver(body, reason)); }
    catch (e) { console.error('partial lead direct save error', e.message); return false; }
  }
  // Else real save via backend POST /calls (idempotent by CallSid, atomic).
  // Returns true ONLY if backend confirmed. No API_URL = honest false.
  const c = config();
  if (!c.apiUrl || !c.apiToken || !body.CallSid || !body.From) {
    console.log(JSON.stringify({ partialLead: 'NOT_SAVED_no_backend', reason }));
    return false;
  }
  try {
    const r = await fetch(`${c.apiUrl}/calls`, { signal: AbortSignal.timeout(5000),
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${c.apiToken}` },
      body: JSON.stringify({ provider: 'twilio', provider_call_id: body.CallSid,
        caller_phone: body.From, source: 'voice_partial_lead',
        call_outcome: 'FAILED', intent: 'callback',
        missing_fields: ['name', 'vehicle', 'service'],
        summary_two_lines_plain: `Partial lead: AI leg failed (${reason}). Call back.` }),
    });
    if (!r.ok) { console.error('partial lead save failed', r.status); return false; }
    return true;
  } catch (e) { console.error('partial lead save error', e.message); return false; }
}

async function notifyTeam(body, kind) {
  // Notification row + outbox are created atomically with the lead in
  // POST /calls. Actual WhatsApp/email delivery worker: not built yet —
  // do not claim the team was notified.
  console.log(JSON.stringify({ notify: kind, via: 'outbox_pending_delivery_worker' }));
  return false;
}

/* Express wiring example (uncomment in the real server):
const express = require('express');
const app = express();
app.use(express.urlencoded({ extended: false }));
// app.use(verifyTwilioSignature(process.env.TWILIO_AUTH_TOKEN)); // required
app.post('/voice/incoming', handleIncomingCall);
app.post('/voice/human-result', handleHumanResult);
app.post('/voice/human-screen', handleHumanScreen);
app.post('/voice/human-screen-result', handleHumanScreenResult);
app.post('/voice/ai-result', handleAiResult);
app.listen(process.env.PORT || 3000);
*/

module.exports = {
  isShopHours,
  torontoNow,
  handleIncomingCall,
  handleHumanResult,
  handleAiResult,
  handleHumanScreen,
  handleHumanScreenResult,
  savePartialLead,
  setOutcomeRecorder,
  setPartialLeadSaver,
  config,
  twimlRingHuman,
  twimlHumanScreen,
  twimlToAi,
  twimlSorry,
};
