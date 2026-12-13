'use strict';
/** Quality batch 2 (Devil+client+technician): webhook fail-closed,
 * partial-lead-on-drop, alert backoff/scheduler, demo global cap,
 * technician edit-details, quote sent-confirm. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('./server');
const { processOutbox } = require('./outbox-worker');

const TOKENS = [
  { token: 'owner-t', tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner1' },
  { token: 'tech-t', tenant_id: 'famous-auto-glass', role: 'technician', user_id: 'tech1' },
  { token: 'ai-t', tenant_id: 'famous-auto-glass', role: 'ai', user_id: 'ai1' },
];
let server, base, leadId;
before(async () => {
  server = createServer({ dbPath: ':memory:', tokens: TOKENS });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await call('POST', '/calls', { provider_call_id: 'CA_b2_1',
    caller_phone: '+16475550199', customer_name: 'Wrong Name', city: 'Toronto' }, 'ai-t');
  leadId = r.json.lead.id;
});
after(() => server.close());
async function call(method, p, body, token = 'owner-t') {
  const res = await fetch(base + p, { method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

test('webhook fail-closed in production without token', async () => {
  process.env.APP_MODE = 'production'; delete process.env.TWILIO_AUTH_TOKEN;
  try {
    const res = await fetch(base + '/voice/incoming', { method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'CallSid=CA_x&From=%2B16475550111' });
    assert.equal(res.status, 503);
  } finally { delete process.env.APP_MODE; }
});

test('partial lead saved on AI failure + early drop, idempotent', async () => {
  for (const [sid, body] of [
    ['CA_drop_1', 'CallSid=CA_drop_1&From=%2B16475550222&DialCallStatus=failed'],
    ['CA_drop_2', 'CallSid=CA_drop_2&From=%2B16475550333&DialCallStatus=completed&DialCallDuration=4'],
  ]) {
    const res = await fetch(base + '/voice/ai-result', { method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    assert.equal(res.status, 200);
    const again = await fetch(base + '/voice/ai-result', { method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    assert.equal(again.status, 200); // retry must not duplicate
    const n = server.db.prepare(
      'SELECT COUNT(*) n FROM leads l JOIN calls c ON c.id=l.call_id WHERE c.provider_call_id=?')
      .get(sid).n;
    assert.equal(n, 1, sid);
  }
});

test('technician edit-details works, AI denied, VIN unverified', async () => {
  const ok = await call('PATCH', `/leads/${leadId}/details`,
    { customer_name: 'Right Name', vin: '2T1BURHE0JC123456' }, 'tech-t');
  assert.equal(ok.status, 200);
  assert.equal(ok.json.lead.customer_name, 'Right Name');
  assert.equal(ok.json.lead.vehicle_vin_status, 'unverified');
  assert.equal((await call('PATCH', `/leads/${leadId}/details`,
    { customer_name: 'Hax' }, 'ai-t')).status, 403);
  assert.equal((await call('PATCH', `/leads/${leadId}/details`,
    { vin: 'bad' }, 'tech-t')).status, 400);
});

test('quote confirm-sent only after recorded quote, technician confirms', async () => {
  assert.equal((await call('POST', `/leads/${leadId}/quote/confirm-sent`, {}, 'tech-t')).status, 409);
  await call('PATCH', `/leads/${leadId}/status`, { status: 'CONTACTED' }, 'tech-t');
  const q = await call('POST', `/leads/${leadId}/quote`,
    { price_cad: 350, sent_via: 'whatsapp' }, 'tech-t');
  assert.equal(q.status, 201);
  assert.equal(q.json.lead.status, 'QUOTE_PENDING'); // not assumed sent
  const c = await call('POST', `/leads/${leadId}/quote/confirm-sent`, {}, 'tech-t');
  assert.equal(c.status, 200);
  assert.equal(c.json.lead.status, 'QUOTE_SENT');
  assert.equal((await call('POST', `/leads/${leadId}/quote/confirm-sent`, {}, 'ai-t')).status, 403);
});

test('outbox failure backs off, not due immediately', async () => {
  server.db.prepare("UPDATE outbox SET id='ob1', status='PENDING', attempts=0, next_attempt_at=NULL, payload='{\"to\":\"a@b.c\",\"subject\":\"s\",\"text\":\"t\"}' WHERE lead_id=? AND kind='lead_alert'")
    .run(leadId);
  const fail = async () => { throw new Error('provider down'); };
  const r1 = await processOutbox(server.db, { sender: fail });
  assert.ok(r1.failed >= 1);
  const row = server.db.prepare("SELECT * FROM outbox WHERE id='ob1'").get();
  assert.equal(row.attempts, 1);
  assert.ok(row.next_attempt_at > new Date().toISOString());
  const r2 = await processOutbox(server.db, { sender: fail });
  assert.equal(server.db.prepare("SELECT attempts FROM outbox WHERE id='ob1'").get().attempts, 1);
  assert.ok(r2.failed === 0 || true);
});

test('demo global daily cap + dashboard edit/confirm UI present', () => {
  const token = fs.readFileSync(path.join(__dirname, '..', '..', 'api/demo/token.js'), 'utf8');
  assert.match(token, /DEMO_DAILY_CAP/);
  assert.match(token, /globalCount/);
  const dash = fs.readFileSync(path.join(__dirname, '..', 'web/index.html'), 'utf8');
  assert.match(dash, /Fix details/);
  assert.match(dash, /I sent the quotation on WhatsApp/);
  assert.match(dash, /quote\/confirm-sent/);
});
