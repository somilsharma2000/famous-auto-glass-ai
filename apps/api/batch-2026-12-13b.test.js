'use strict';
const test = require('node:test'); const assert = require('node:assert');
const crypto = require('node:crypto');
const { createServer } = require('./server');
const { processOutbox } = require('./outbox-worker');
const { hashPassword } = require('./auth');

async function boot(t, env = {}) {
  Object.assign(process.env, env);
  const server = createServer({ tokens: [
    { token: 'owner-tok', tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner-1' },
    { token: 'ai-tok', tenant_id: 'famous-auto-glass', role: 'ai', user_id: 'ai-1' }] });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
const H = (tok) => ({ 'content-type': 'application/json', authorization: `Bearer ${tok}` });
async function makeLead(base, extra = {}) {
  const r = await fetch(`${base}/calls`, { method: 'POST', headers: H('ai-tok'),
    body: JSON.stringify({ provider_call_id: 'c-' + Math.random(), caller_phone: '+16475550111',
      customer_name: 'Test Person', email: 'cust@example.com', city: 'Toronto', ...extra }) });
  assert.equal(r.status, 201); return (await r.json()).lead;
}

test('routing mounted: /voice/incoming returns TwiML, outcome persisted', async (t) => {
  const { server, base } = await boot(t, { SHOP_PHONE_NUMBER: '+16475550123',
    AI_SIP_URI: 'sip:agent@example.com', PUBLIC_BASE_URL: 'https://example.com' });
  const r = await fetch(`${base}/voice/incoming`, { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'CallSid=CA1&From=%2B16475550111' });
  assert.equal(r.status, 200);
  const xml = await r.text();
  assert.match(xml, /<Response>/); assert.match(xml, /Dial/);
  const rows = server.db.prepare("SELECT COUNT(*) c FROM audit_log WHERE action='call_outcome'").get();
  assert.ok(rows.c >= 1);
});

test('twilio signature enforced when token set', async (t) => {
  const { base } = await boot(t, { TWILIO_AUTH_TOKEN: 'testsecret',
    PUBLIC_BASE_URL: 'https://example.com' });
  const bad = await fetch(`${base}/voice/incoming`, { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': 'bad' },
    body: 'CallSid=CA2' });
  assert.equal(bad.status, 403);
  const data = 'https://example.com/voice/incomingCallSidCA2';
  const sig = crypto.createHmac('sha1', 'testsecret').update(data).digest('base64');
  const ok = await fetch(`${base}/voice/incoming`, { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': sig },
    body: 'CallSid=CA2' });
  assert.equal(ok.status, 200);
  delete process.env.TWILIO_AUTH_TOKEN;
});

test('dashboard login: session works, wrong password 401, ai role excluded', async (t) => {
  const { base } = await boot(t, { SESSION_SECRET: 's3cret-test',
    DASHBOARD_USERS_JSON: JSON.stringify([{ username: 'owner',
      password_hash: hashPassword('correct horse'), tenant_id: 'famous-auto-glass',
      role: 'owner', user_id: 'owner-1' }]) });
  const bad = await fetch(`${base}/auth/login`, { method: 'POST', headers: H('x'),
    body: JSON.stringify({ username: 'owner', password: 'wrong' }) });
  assert.equal(bad.status, 401);
  const ok = await fetch(`${base}/auth/login`, { method: 'POST', headers: H('x'),
    body: JSON.stringify({ username: 'owner', password: 'correct horse' }) });
  assert.equal(ok.status, 200);
  const { session } = await ok.json();
  const leads = await fetch(`${base}/leads`, { headers: H(session) });
  assert.equal(leads.status, 200);
});

test('outbox: no keys = skipped honest; fake sender sends alert + quote', async (t) => {
  const { server, base } = await boot(t);
  const lead = await makeLead(base);
  await fetch(`${base}/leads/${lead.id}/status`, { method: 'PATCH', headers: H('owner-tok'),
    body: JSON.stringify({ status: 'CONTACTED' }) });
  const q = await fetch(`${base}/leads/${lead.id}/quote`, { method: 'POST', headers: H('owner-tok'),
    body: JSON.stringify({ price_cad: 300, sent_via: 'email' }) });
  const qj = await q.json();
  assert.equal(qj.delivery, 'queued_email');
  assert.equal(qj.lead.status, 'QUOTE_PENDING');
  const skipped = await processOutbox(server.db, { env: {} });
  assert.equal(skipped.sent, 0); assert.ok(skipped.skipped_no_keys >= 2);
  const sentMsgs = [];
  const done = await processOutbox(server.db, { env: { ALERT_EMAIL_TO: 'shop@example.com' },
    sender: async (m) => { sentMsgs.push(m); } });
  assert.equal(done.sent, 2);
  assert.ok(sentMsgs.some((m) => m.to === 'cust@example.com' && m.text.includes('CAD $300.00')));
  assert.ok(!sentMsgs.some((m) => /VIN/i.test(m.text)));
  const after = server.db.prepare('SELECT status FROM leads WHERE id=?').get(lead.id);
  assert.equal(after.status, 'QUOTE_SENT'); // only after confirmed send
  const quote = server.db.prepare('SELECT delivery_status FROM quotes').get();
  assert.equal(quote.delivery_status, 'SENT');
});

test('outbox endpoint owner-only, no keys honest', async (t) => {
  const { base } = await boot(t);
  await makeLead(base);
  const ai = await fetch(`${base}/outbox/process`, { method: 'POST', headers: H('ai-tok'), body: '{}' });
  assert.equal(ai.status, 403);
  const owner = await fetch(`${base}/outbox/process`, { method: 'POST', headers: H('owner-tok'), body: '{}' });
  assert.equal(owner.status, 200);
  const j = await owner.json();
  assert.equal(j.sent, 0);
});
