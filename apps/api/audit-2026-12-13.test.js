'use strict';
/* Audit batch 2026-12-13 regression tests: role loopholes + validation. */
const test = require('node:test');
const assert = require('node:assert');
const { createServer } = require('./server');

async function boot(t) {
  const server = createServer({ tokens: [
    { token: 'owner-tok', tenant_id: 'fag', role: 'owner', user_id: 'owner1' },
    { token: 'ai-tok', tenant_id: 'fag', role: 'ai', user_id: 'ai1' },
    { token: 'tech-tok', tenant_id: 'fag', role: 'technician', user_id: 'tech1' },
  ] });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}
const H = (tok) => ({ 'content-type': 'application/json', authorization: `Bearer ${tok}` });
async function call(base, tok, body) {
  const r = await fetch(`${base}/calls`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
}

test('AI role cannot change status or quote a price (403)', async (t) => {
  const base = await boot(t);
  const { json } = await call(base, 'ai-tok', { provider_call_id: 'c1', caller_phone: '+16475550101' });
  const leadId = json.lead.id;
  const patch = await fetch(`${base}/leads/${leadId}/status`, { method: 'PATCH', headers: H('ai-tok'), body: JSON.stringify({ status: 'CONTACTED' }) });
  assert.equal(patch.status, 403);
  const quote = await fetch(`${base}/leads/${leadId}/quote`, { method: 'POST', headers: H('ai-tok'), body: JSON.stringify({ price_cad: 300 }) });
  assert.equal(quote.status, 403);
});

test('schema-invalid enums/types rejected 400, not stored', async (t) => {
  const base = await boot(t);
  const bads = [
    { provider_call_id: 'b1', caller_phone: '+1', vin_status: 'confirmed' },
    { provider_call_id: 'b2', caller_phone: '+1', paying: 'cash' },
    { provider_call_id: 'b4', caller_phone: '+1', vehicle_year: 'abc' },
    { provider_call_id: 'b5', caller_phone: '+1', missing_fields: 'name' },
    { provider_call_id: 123, caller_phone: '+1' },
    { provider_call_id: 'b7', caller_phone: '+1', urgency_class: 'accident' },
    { provider_call_id: 'b8', caller_phone: '+1', urgency_class: 'high' },
  ];
  for (const b of bads) assert.equal((await call(base, 'ai-tok', b)).status, 400, JSON.stringify(b));
  const ok = await call(base, 'ai-tok', { provider_call_id: 'ok1', caller_phone: '+16475550102',
    vin_status: 'verified', paying: 'insurance', urgency_class: 'accident_related' });
  assert.equal(ok.status, 201);
  const q = await call(base, 'ai-tok', { provider_call_id: 'b3', caller_phone: '+16475550109', vin: 'SHORT' });
  assert.equal(q.status, 201); // V7 quarantine, lead not lost
});

test('repeat caller contact details refresh, quote sent_via validated', async (t) => {
  const base = await boot(t);
  await call(base, 'ai-tok', { provider_call_id: 'r1', caller_phone: '+16475550103' });
  const second = await call(base, 'ai-tok', { provider_call_id: 'r2', caller_phone: '+16475550103',
    customer_name: 'Test Person', email: 'test@example.com' });
  assert.equal(second.json.lead.customer_name, 'Test Person');
  const leadId = second.json.lead.id;
  await fetch(`${base}/leads/${leadId}/status`, { method: 'PATCH', headers: H('tech-tok'), body: JSON.stringify({ status: 'CONTACTED' }) });
  const badQuote = await fetch(`${base}/leads/${leadId}/quote`, { method: 'POST', headers: H('tech-tok'),
    body: JSON.stringify({ price_cad: 300, sent_via: 'pigeon' }) });
  assert.equal(badQuote.status, 400);
});

test('GET /leads limit is capped', async (t) => {
  const base = await boot(t);
  for (let i = 0; i < 3; i++) await call(base, 'ai-tok', { provider_call_id: `l${i}`, caller_phone: `+1647555011${i}` });
  const r = await fetch(`${base}/leads?limit=2`, { headers: H('owner-tok') });
  assert.equal((await r.json()).leads.length, 2);
});
