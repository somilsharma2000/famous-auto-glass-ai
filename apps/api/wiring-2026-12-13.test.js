'use strict';
/** Wiring journey: voice save_lead payload (role ai) -> POST /calls ->
 * dashboard login session -> GET /leads visible. Plus repeat-caller and
 * validation/outbox gaps closed 2026-12-13 (Team 2 audit). */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('./server');
const authLib = require('./auth');
const { processOutbox } = require('./outbox-worker');

const AI = 'ai-token-test', OWNER = 'owner-token-test';
let server, base;
before(async () => {
  process.env.SESSION_SECRET = 'test-session-secret';
  process.env.DASHBOARD_USERS_JSON = JSON.stringify([{
    username: 'owner', password_hash: authLib.hashPassword('correct horse'),
    tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner-1' }]);
  server = createServer({ tokens: [
    { token: AI, tenant_id: 'famous-auto-glass', role: 'ai', user_id: 'ai-1' },
    { token: OWNER, tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner-1' }] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = async (method, p, body, token) => {
  const res = await fetch(base + p, { method,
    headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
};
// Exact shape apps/voice-agent/agent.py build_lead() emits.
const saveLead = (callId) => ({ provider: 'livekit', provider_call_id: callId,
  caller_phone: '+16475550123', customer_name: 'Demo Caller',
  email: 'demo@example.com', city: 'Toronto', vehicle_year: 2022,
  vehicle_make: 'Toyota', vehicle_model: 'RAV4', vin_status: 'not_given',
  service_needed: 'Windshield Replacement', glass_position: 'windshield',
  damage_type: 'crack', nearest_intersection: 'Kennedy Rd & Lawrence Ave',
  mobile_service: true, paying: 'insurance',
  summary_two_lines_plain: 'Cracked windshield. Preferred time: tomorrow morning.',
  urgency_class: 'normal', price_promised_by_ai: false, missing_fields: [] });

test('voice save_lead -> dashboard login -> lead visible', async () => {
  const created = await call('POST', '/calls', saveLead('livekit-room-1'), AI);
  assert.equal(created.status, 201);
  const login = await call('POST', '/auth/login',
    { username: 'owner', password: 'correct horse' });
  assert.equal(login.status, 200);
  const leads = await call('GET', '/leads', undefined, login.json.session);
  const card = leads.json.leads.find((l) => l.id === created.json.lead.id);
  assert.ok(card, 'lead visible in dashboard list');
  assert.equal(card.customer_name, 'Demo Caller');
  assert.equal(card.vehicle_make, 'Toyota');
  assert.equal(card.mobile_service, true);
  assert.equal(card.paying, 'insurance');
  assert.equal(card.price_promised_by_ai, false);
});

test('repeat caller, new call id = second lead (not deduped by phone)', async () => {
  const again = await call('POST', '/calls', saveLead('livekit-room-2'), AI);
  assert.equal(again.status, 201);
  assert.equal(again.json.duplicate, false);
  const leads = await call('GET', '/leads', undefined, OWNER);
  assert.equal(leads.json.leads.length, 2);
});

test('garbage vehicle_make type rejected 400, not 500', async () => {
  const bad = { ...saveLead('livekit-room-3'), vehicle_make: { x: 1 } };
  assert.equal((await call('POST', '/calls', bad, AI)).status, 400);
});

test('health honest: recording off, storage named', async () => {
  const h = await call('GET', '/health');
  assert.equal(h.json.recording, false);
  assert.equal(h.json.storage, 'sqlite');
  assert.equal(h.json.login_configured, true);
});

test('outbox: no alert recipient skips without burning attempts', async () => {
  const before = server.db.prepare(
    "SELECT attempts FROM outbox WHERE kind='lead_alert' LIMIT 1").get();
  const r = await processOutbox(server.db, {
    env: { RESEND_API_KEY: 'k', EMAIL_FROM: 'a@b.c' }, // no ALERT_EMAIL_TO
    sender: async () => { throw new Error('must not send'); } });
  assert.ok(r.skipped_no_recipient >= 1);
  const afterRow = server.db.prepare(
    "SELECT attempts, status FROM outbox WHERE kind='lead_alert' LIMIT 1").get();
  assert.equal(afterRow.attempts, before.attempts);
  assert.equal(afterRow.status, 'PENDING');
});
