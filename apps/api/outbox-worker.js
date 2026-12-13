'use strict';
/**
 * Outbox worker — sends queued email alerts/quotes, honestly.
 * No keys = NO send, rows stay PENDING, result says skipped_no_keys.
 * Never claim delivered without provider 2xx. VIN never in alert email.
 * Env: RESEND_API_KEY, ALERT_EMAIL_TO, EMAIL_FROM (verified sender).
 */
function emailConfig(env = process.env) {
  return { apiKey: env.RESEND_API_KEY || '', alertTo: env.ALERT_EMAIL_TO || '',
    from: env.EMAIL_FROM || '' };
}
function leadAlertText(lead) {
  const urgent = lead.urgency_class && lead.urgency_class !== 'normal'
    ? ` [${lead.urgency_class}]` : '';
  return { subject: `New customer${urgent} — Famous Auto Glass`,
    text: [lead.summary_two_lines || 'New enquiry from AI receptionist.',
      `Name: ${lead.customer_name || 'not told'}`,
      `Phone: ${lead.customer_phone || 'not told'}`,
      `City: ${lead.city || 'not told'}`,
      'Open the dashboard for full details. AI did not quote any price.'].join('\n') };
}
function quoteText(lead, quote) {
  const price = (quote.price_cents / 100).toFixed(2);
  const first = (lead.customer_name || 'there').split(' ')[0];
  if (lead.paying === 'insurance') {
    return { subject: 'Famous Auto Glass — next step for your glass claim',
      text: `Hello ${first}, this is Famous Auto Glass. We can help with your vehicle glass and the insurance claim paperwork. Please call us at 647-513-0423 or reply to this email and we will confirm the next step. Thank you.` };
  }
  return { subject: 'Famous Auto Glass — your quotation',
    text: `Hello ${first}, this is Famous Auto Glass. Your quotation is CAD $${price}${quote.tax_note ? ` (${quote.tax_note})` : ''}. Please reply to this email to book a time, or call us at 647-513-0423. Thank you.` };
}
async function sendEmail({ to, subject, text }, cfg, fetchFn = fetch) {
  const r = await fetchFn('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ from: cfg.from, to: [to], subject, text }) });
  if (!r.ok) throw new Error(`email provider HTTP ${r.status}`);
  return r.json().catch(() => ({}));
}
/** Process PENDING outbox rows. sender injectable for tests. */
async function processOutbox(db, { env = process.env, sender = null, limit = 20 } = {}) {
  const cfg = emailConfig(env);
  const nowIso = new Date().toISOString();
  const rows = db.prepare(
    `SELECT * FROM outbox WHERE status='PENDING' AND channel='email'
     AND (next_attempt_at IS NULL OR next_attempt_at<=?) ORDER BY created_at LIMIT ?`)
    .all(nowIso, limit);
  if (!sender && (!cfg.apiKey || !cfg.from)) {
    return { sent: 0, failed: 0, skipped_no_keys: rows.length, pending: rows.length };
  }
  let sent = 0, failed = 0, skippedNoRecipient = 0;
  for (const row of rows) {
    let payload;
    try { payload = JSON.parse(row.payload || '{}'); } catch {
      // F-16: one corrupt row must not kill all alerts — dead-letter it.
      db.prepare("UPDATE outbox SET status='FAILED', attempts=attempts+1, last_error='corrupt payload' WHERE id=?").run(row.id);
      failed++; continue;
    }
    try {
      const to = payload.to || cfg.alertTo;
      if (!to) { skippedNoRecipient++; continue; } // config gap, not a send failure
      const msg = { to, subject: payload.subject, text: payload.text };
      if (sender) await sender(msg); else await sendEmail(msg, cfg);
      const t = new Date().toISOString();
      db.prepare("UPDATE outbox SET status='SENT', attempts=attempts+1, sent_at=?, last_error=NULL WHERE id=?")
        .run(t, row.id);
      db.prepare("UPDATE notifications SET status='SENT', attempts=attempts+1, sent_at=? WHERE lead_id=? AND channel='email' AND status='PENDING'")
        .run(t, row.lead_id);
      if (row.kind === 'quote_send' && payload.quote_id) {
        db.prepare("UPDATE quotes SET delivery_status='SENT', sent_at=? WHERE id=?").run(t, payload.quote_id);
        db.prepare("UPDATE leads SET status='QUOTE_SENT', updated_at=? WHERE id=? AND status='QUOTE_PENDING'")
          .run(t, row.lead_id);
      }
      sent++;
    } catch (e) {
      failed++;
      const attempts = row.attempts + 1;
      // Backoff 1m,5m,15m,60m — a down provider must not be hammered,
      // and a failed alert must retry by itself (scheduler below).
      const backoffMin = [1, 5, 15, 60][Math.min(attempts - 1, 3)];
      const nextAt = new Date(Date.now() + backoffMin * 60e3).toISOString();
      db.prepare('UPDATE outbox SET attempts=?, last_error=?, status=?, next_attempt_at=? WHERE id=?')
        .run(attempts, String(e.message).slice(0, 200), attempts >= 5 ? 'FAILED' : 'PENDING', nextAt, row.id);
    }
  }
  return { sent, failed, skipped_no_keys: 0, skipped_no_recipient: skippedNoRecipient };
}
/** Alert scheduler: process due outbox rows on an interval.
 * Honest limit: single-instance timer; hosted multi-instance needs a
 * real cron/queue + row locking. Returns timer (unref'd). */
function startOutboxScheduler(db, intervalMs = 60000) {
  const tick = () => { processOutbox(db).catch(() => {}); };
  const timer = setInterval(tick, Math.max(5000, intervalMs));
  if (timer.unref) timer.unref();
  return timer;
}
module.exports = { processOutbox, leadAlertText, quoteText, emailConfig, sendEmail, startOutboxScheduler };
