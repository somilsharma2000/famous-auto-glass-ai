'use strict';
/** Phase 3 backend tests — run: node --test apps/api/server.test.js */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createServer } = require('./server');

const TOKEN = 'test-token-not-a-real-secret';
let server, base;
before(async () => {
  server = createServer({ dbPath: ':memory:', token: TOKEN });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function call(method, path, body, token = TOKEN) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}
const sampleCall = {
  provider_call_id: 'CA_test_001', caller_phone: '+16475550123',
  customer_name: 'Test Customer', city: 'Scarborough',
  vehicle_year: 2021, vehicle_make: 'Honda', vehicle_model: 'Civic',
  service_needed: 'Windshield Replacement', glass_position: 'windshield',
  damage_type: 'crack', mobile_service: true, paying: 'insurance',
  urgency_class: 'normal', language: 'en-CA', is_demo: true,
  summary_two_lines_plain: 'Cracked windshield, 2021 Civic, Scarborough. Insurance.',
};

test('health is public and honest about local mode', async () => {
  const r = await call('GET', '/health', undefined, null);
  assert.equal(r.status, 200); assert.equal(r.json.mode, 'local');
});

test('unauthorized access = 401 (no token and wrong token)', async () => {
  assert.equal((await call('GET', '/leads', undefined, null)).status, 401);
  assert.equal((await call('GET', '/leads', undefined, 'wrong')).status, 401);
  assert.equal((await call('POST', '/calls', sampleCall, null)).status, 401);
});

test('POST /calls creates call+lead fast (<60s gate, measured ms)', async () => {
  const t0 = Date.now();
  const r = await call('POST', '/calls', sampleCall);
  const ms = Date.now() - t0;
  assert.equal(r.status, 201);
  assert.equal(r.json.lead.status, 'NEW');
  assert.equal(r.json.lead.price_promised_by_ai, false);
  assert.ok(ms < 60000, `lead creation took ${ms}ms`);
  console.log(`  lead created in ${ms}ms`);
});

test('idempotency: duplicate provider_call_id = 1 record only', async () => {
  const r = await call('POST', '/calls', sampleCall);
  assert.equal(r.status, 200); assert.equal(r.json.duplicate, true);
  const leads = await call('GET', '/leads');
  assert.equal(leads.json.leads.length, 1);
});

test('AI price promise is rejected (422)', async () => {
  const r = await call('POST', '/calls',
    { ...sampleCall, provider_call_id: 'CA_test_002', price_promised_by_ai: true });
  assert.equal(r.status, 422);
});

test('missing required fields rejected; bad urgency rejected', async () => {
  assert.equal((await call('POST', '/calls', { caller_phone: '+1' })).status, 400);
  assert.equal((await call('POST', '/calls',
    { ...sampleCall, provider_call_id: 'CA_x', urgency_class: 'panic' })).status, 400);
});

test('status transitions: valid path works, invalid jump rejected 409', async () => {
  const leads = await call('GET', '/leads');
  const leadId = leads.json.leads[0].id;
  const bad = await call('PATCH', `/leads/${leadId}/status`, { status: 'APPROVED' });
  assert.equal(bad.status, 409);
  for (const s of ['CONTACTED', 'QUOTE_PENDING']) {
    const r = await call('PATCH', `/leads/${leadId}/status`, { status: s });
    assert.equal(r.status, 200); assert.equal(r.json.lead.status, s);
  }
  assert.equal((await call('PATCH', '/leads/nope/status', { status: 'CONTACTED' })).status, 404);
});

test('quote: technician price only, validation + approval required', async () => {
  const leads = await call('GET', '/leads');
  const leadId = leads.json.leads[0].id;
  assert.equal((await call('POST', `/leads/${leadId}/quote`,
    { price_cad: -5, approved_by: 'tech' })).status, 400);
  // approved_by now comes from auth identity; body value is ignored (P0)
  const ok = await call('POST', `/leads/${leadId}/quote`,
    { price_cad: 450, approved_by: 'technician-demo', sent_via: 'whatsapp' });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.lead.status, 'QUOTE_PENDING'); // recorded, not sent (honest delivery)
  assert.equal(ok.json.delivery, 'whatsapp_link_ready'); // wa.me link ready, NOT auto-sent (honest)
  // re-quote from QUOTE_PENDING allowed (price correction before send)
  assert.equal((await call('POST', `/leads/${leadId}/quote`,
    { price_cad: 400, approved_by: 'technician-demo' })).status, 201);
});

test('full lifecycle to CLOSED', async () => {
  const leads = await call('GET', '/leads?status=QUOTE_PENDING');
  const leadId = leads.json.leads[0].id;
  assert.equal((await call('PATCH', `/leads/${leadId}/status`, { status: 'APPROVED' })).status, 200);
  assert.equal((await call('PATCH', `/leads/${leadId}/status`, { status: 'CLOSED' })).status, 200);
  assert.equal((await call('PATCH', `/leads/${leadId}/status`, { status: 'NEW' })).status, 409);
});

test('audit + notification rows written', async () => {
  const n = server.db.prepare('SELECT COUNT(*) c FROM notifications').get().c;
  const a = server.db.prepare('SELECT COUNT(*) c FROM audit_log').get().c;
  assert.ok(n >= 1 && a >= 3, `notifications=${n} audit=${a}`);
});
