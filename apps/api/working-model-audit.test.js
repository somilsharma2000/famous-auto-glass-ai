'use strict';
/** Working-model audit 2026-12-13: booking was a dead table, reports counted
 * declined-closed as booked, consent/timing/assign/follow-up fields missing,
 * WhatsApp quote link ignored CASL consent, no PIPEDA erasure. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createServer } = require('./server');
const TOKENS = [
  { token: 'owner-t', tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner1' },
  { token: 'tech-t', tenant_id: 'famous-auto-glass', role: 'technician', user_id: 'tech1' },
  { token: 'ai-t', tenant_id: 'famous-auto-glass', role: 'ai', user_id: 'ai1' },
];
let server, base, leadId, custId;
async function call(method, p, body, token = 'owner-t') {
  const res = await fetch(base + p, { method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
before(async () => {
  server = createServer({ dbPath: ':memory:', tokens: TOKENS });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await call('POST', '/calls', { provider_call_id: 'CA_wm_1',
    caller_phone: '+16475550444', customer_name: 'Sam', city: 'Toronto',
    preferred_timing: 'tomorrow morning', message_consent: false }, 'ai-t');
  assert.equal(r.status, 201);
  leadId = r.json.lead.id; custId = r.json.lead.customer_id;
  assert.equal(r.json.lead.preferred_timing, 'tomorrow morning');
  assert.equal(r.json.lead.message_consent, false);
});
after(() => server.close());

test('WhatsApp customer quote blocked without consent, team forward ok', async () => {
  const r = await call('GET', `/leads/${leadId}/whatsapp?price_cad=300`, undefined, 'tech-t');
  assert.equal(r.json.customer_whatsapp_url, null);
  assert.ok(r.json.team_forward_url);
  assert.match(r.json.note, /said no/);
  const e = await call('PATCH', `/leads/${leadId}/details`,
    { message_consent: true, assigned_to: 'tech1', follow_up_at: '2020-01-01T00:00:00Z' }, 'tech-t');
  assert.equal(e.json.lead.message_consent, true);
  const r2 = await call('GET', `/leads/${leadId}/whatsapp?price_cad=300`, undefined, 'tech-t');
  assert.ok(r2.json.customer_whatsapp_url.includes('wa.me'));
});

test('booking only after approval, job created once, report counts real jobs', async () => {
  let r = await call('POST', `/leads/${leadId}/book`,
    { scheduled_for: '2026-12-15T14:00:00Z', technician: 'tech1' }, 'tech-t');
  assert.equal(r.status, 409); // NEW cannot book
  await call('PATCH', `/leads/${leadId}/status`, { status: 'CONTACTED' }, 'tech-t');
  r = await call('POST', `/leads/${leadId}/quote`, { price_cad: 320, sent_via: 'whatsapp' }, 'tech-t');
  assert.equal(r.status, 201);
  await call('POST', `/leads/${leadId}/quote/confirm-sent`, {}, 'tech-t');
  await call('PATCH', `/leads/${leadId}/status`, { status: 'APPROVED' }, 'tech-t');
  r = await call('POST', `/leads/${leadId}/book`,
    { scheduled_for: '2026-12-15T14:00:00Z', technician: 'tech1' }, 'tech-t');
  assert.equal(r.status, 201); assert.equal(r.json.status, 'SCHEDULED');
  r = await call('POST', `/leads/${leadId}/book`,
    { scheduled_for: '2026-12-16T14:00:00Z' }, 'tech-t');
  assert.equal(r.status, 409); // no double booking
  const jobs = await call('GET', '/jobs', undefined, 'tech-t');
  assert.equal(jobs.json.jobs.length, 1);
  const rep = await call('GET', '/reports/summary');
  assert.equal(rep.json.jobs_booked, 1);
  assert.equal(rep.json.follow_up_due, 1);
});

test('declined-closed is NOT counted as booked', async () => {
  const r = await call('POST', '/calls', { provider_call_id: 'CA_wm_2',
    caller_phone: '+16475550555', customer_name: 'Dee' }, 'ai-t');
  const id2 = r.json.lead.id;
  await call('PATCH', `/leads/${id2}/status`, { status: 'QUOTE_PENDING' }, 'tech-t'); // NEW->QUOTE_PENDING now allowed
  await call('PATCH', `/leads/${id2}/status`, { status: 'DECLINED' }, 'tech-t');
  await call('PATCH', `/leads/${id2}/status`, { status: 'CLOSED' }, 'tech-t');
  const rep = await call('GET', '/reports/summary');
  assert.equal(rep.json.jobs_booked, 1); // unchanged
});

test('PIPEDA erasure owner-only, removes customer+leads', async () => {
  let r = await call('DELETE', `/customers/${custId}`, undefined, 'tech-t');
  assert.equal(r.status, 403);
  r = await call('DELETE', `/customers/${custId}`);
  assert.equal(r.status, 200); assert.equal(r.json.erased, true);
  const leads = await call('GET', '/leads');
  assert.ok(!leads.json.leads.some((l) => l.id === leadId));
});
