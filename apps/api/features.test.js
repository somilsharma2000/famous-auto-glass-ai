'use strict';
/** Prompts 2-3 features proof — Dept A financial, B recovery, C intelligence. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const feat = require('./features');
const { createServer } = require('./server');

test('A: duration/silence/retry caps + capped cost', () => {
  const r = feat.assessCall({ duration_sec: 3600, silence_sec: 30, retry_attempt: 9 });
  assert.deepEqual(r.flags.sort(), ['over_max_duration', 'per_call_cost_cap', 'retry_cap_exceeded', 'silence_timeout']);
  assert.equal(r.billable_sec, 600); assert.equal(r.est_cost_cents, 150);
  assert.equal(r.cost_is_estimate, true); assert.equal(r.action, 'end_call_silence');
  assert.equal(feat.assessCall({ duration_sec: 120 }).est_cost_cents, 30);
});
test('C: intent/urgency/knowledge-gap flags', () => {
  const r = feat.classifyIntelligence({ summary_two_lines_plain: 'Accident today, how much and warranty?', missing_fields: [] });
  assert.equal(r.intent, 'quotation'); assert.equal(r.urgency_suggested, 'accident_related');
  assert.equal(r.knowledge_gap, true); assert.equal(r.confidence, 'high');
  assert.equal(feat.classifyIntelligence({ text: 'please call me back' }).intent, 'callback');
});
test('B: recovery reasons + conversion funnel', () => {
  const old = new Date(Date.now() - 3600e3).toISOString();
  const reasons = feat.recoveryReasons({ status: 'NEW', created_at: old, missing_fields: ['name', 'vehicle'], assigned_to: null });
  assert.ok(reasons.includes('abandoned_or_partial') && reasons.includes('missed_no_contact_30m') && reasons.includes('unassigned'));
  assert.deepEqual(feat.recoveryReasons({ status: 'CLOSED', created_at: old, missing_fields: [] }), []);
  assert.equal(feat.conversionFunnel({ leads: 10, quoted: 5, approved: 2, jobs: 1 }).lead_to_job_pct, 10);
});

const TOKEN = 'test-token-not-a-real-secret';
let server, base;
before(async () => { server = createServer({ dbPath: ':memory:', token: TOKEN });
  await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());
async function call(m, p, b) { const res = await fetch(base + p, { method: m,
  headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
  body: b === undefined ? undefined : JSON.stringify(b) });
  return { status: res.status, json: await res.json() }; }

test('integration: call stores cost/intel, reports + queue + callback work', async () => {
  const cb = new Date(Date.now() - 60e3).toISOString();
  const r = await call('POST', '/calls', { provider_call_id: 'CA_feat_1', caller_phone: '+16475550199',
    duration_sec: 180, summary_two_lines_plain: 'Windshield cracked, need quote today, how much?',
    missing_fields: ['vin'], callback_at: cb });
  assert.equal(r.status, 201); assert.equal(r.json.financial.est_cost_cents, 45);
  assert.equal(r.json.intelligence.knowledge_gap, true);
  assert.equal(r.json.lead.knowledge_gap, 1);
  const costs = await call('GET', '/reports/costs');
  assert.equal(costs.json.est_cost_cents, 45); assert.equal(costs.json.cost_per_lead_cents, 45);
  assert.equal(costs.json.cost_is_estimate, true);
  const q = await call('GET', '/recovery/queue');
  assert.ok(q.json.queue.some((x) => x.reasons.includes('callback_due')));
  const conv = await call('GET', '/reports/conversion');
  assert.equal(conv.json.leads, 1); assert.equal(conv.json.lead_to_job_pct, 0);
  const bad = await call('POST', `/leads/${r.json.lead.id}/callback`, { callback_at: 'junk' });
  assert.equal(bad.status, 400);
  const ok = await call('POST', `/leads/${r.json.lead.id}/callback`,
    { callback_at: new Date(Date.now() + 3600e3).toISOString() });
  assert.equal(ok.status, 200); assert.ok(ok.json.lead.callback_at);
});
