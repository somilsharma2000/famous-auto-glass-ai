'use strict';
/** P0 audit regression tests — run: node --test apps/api/p0-audit.test.js */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('./server');

const TOKENS = [
  { token: 'owner-a-token', tenant_id: 'tenant-a', role: 'owner', user_id: 'owner-a' },
  { token: 'tech-a-token', tenant_id: 'tenant-a', role: 'technician', user_id: 'tech-a' },
  { token: 'ai-a-token', tenant_id: 'tenant-a', role: 'ai', user_id: 'ai-a' },
  { token: 'owner-b-token', tenant_id: 'tenant-b', role: 'owner', user_id: 'owner-b' },
];
async function boot(opts = {}) {
  const server = createServer({ dbPath: ':memory:', tokens: TOKENS, ...opts });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method,
      headers: { 'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  return { server, call };
}
const callBody = { provider_call_id: 'CA_p0_1', caller_phone: '+16475550199',
  customer_name: 'P0 Test', service_needed: 'Windshield Replacement', is_demo: true };

test('crash mid-transaction: nothing partial survives, retry creates exactly one lead', async () => {
  const { server, call } = await boot({ _testFailAfterCallInsert: true });
  const r1 = await call('POST', '/calls', callBody, 'ai-a-token');
  assert.equal(r1.status, 500);
  for (const tbl of ['calls', 'leads', 'customers', 'notifications', 'outbox', 'webhook_events']) {
    assert.equal(server.db.prepare(`SELECT COUNT(*) c FROM ${tbl}`).get().c, 0, tbl);
  }
  server.close();
  // fresh server = process restart after crash; same webhook retried
  const b2 = await boot();
  const ok = await b2.call('POST', '/calls', callBody, 'ai-a-token');
  assert.equal(ok.status, 201);
  const dup = await b2.call('POST', '/calls', callBody, 'ai-a-token');
  assert.equal(dup.json.duplicate, true);
  assert.equal(b2.server.db.prepare('SELECT COUNT(*) c FROM leads').get().c, 1);
  assert.equal(b2.server.db.prepare('SELECT COUNT(*) c FROM outbox').get().c, 1);
  assert.equal(b2.server.db.prepare('SELECT COUNT(*) c FROM webhook_events').get().c, 1);
  b2.server.close();
});

test('recovery: legacy call without lead gets lead on retry, not duplicate-null', async () => {
  const { server, call } = await boot();
  server.db.prepare(`INSERT INTO calls (id,tenant_id,provider_call_id,caller_phone,created_at)
    VALUES ('legacy1','tenant-a','CA_legacy','+16475550199',?)`).run(new Date().toISOString());
  const r = await call('POST', '/calls', { ...callBody, provider_call_id: 'CA_legacy' }, 'ai-a-token');
  assert.equal(r.status, 201); assert.equal(r.json.recovered, true);
  assert.ok(r.json.lead && r.json.lead.id);
  server.close();
});

test('tenant isolation: cross-tenant lead invisible (404), list empty', async () => {
  const { server, call } = await boot();
  const made = await call('POST', '/calls', callBody, 'ai-a-token');
  const leadId = made.json.lead.id;
  assert.equal((await call('GET', '/leads', undefined, 'owner-b-token')).json.leads.length, 0);
  assert.equal((await call('PATCH', `/leads/${leadId}/status`, { status: 'CONTACTED' }, 'owner-b-token')).status, 404);
  assert.equal((await call('POST', `/leads/${leadId}/quote`, { price_cad: 100 }, 'owner-b-token')).status, 404);
  server.close();
});

test('roles: technician cannot create calls, ai cannot list leads', async () => {
  const { server, call } = await boot();
  assert.equal((await call('POST', '/calls', callBody, 'tech-a-token')).status, 403);
  assert.equal((await call('GET', '/leads', undefined, 'ai-a-token')).status, 403);
  assert.equal((await call('GET', '/leads', undefined, 'bad-token')).status, 401);
  server.close();
});

test('approved_by from auth identity, body spoof ignored', async () => {
  const { server, call } = await boot();
  const made = await call('POST', '/calls', callBody, 'ai-a-token');
  const leadId = made.json.lead.id;
  await call('PATCH', `/leads/${leadId}/status`, { status: 'CONTACTED' }, 'tech-a-token');
  const q = await call('POST', `/leads/${leadId}/quote`,
    { price_cad: 450, approved_by: 'spoofed-boss' }, 'tech-a-token');
  assert.equal(q.status, 201); assert.equal(q.json.approved_by, 'tech-a');
  assert.equal(server.db.prepare('SELECT approved_by FROM quotes').get().approved_by, 'tech-a');
  server.close();
});

test('brain contradictions gone (regression grep)', () => {
  const root = path.join(__dirname, '..', '..', 'packages', 'business-rules');
  const rules = fs.readFileSync(path.join(root, 'rules.md'), 'utf8');
  const behaviour = fs.readFileSync(path.join(root, 'behaviour.md'), 'utf8');
  assert.ok(!/discloses it is AI and that the call is recorded/.test(rules));
  assert.match(rules, /recording disclosure ONLY if recording is enabled and approved/i);
  assert.ok(!/lifetime workmanship\s*\n?\s*warranty/.test(behaviour));
  assert.match(behaviour, /[Ww]arranty[\s\S]{0,200}written wording/);
});
