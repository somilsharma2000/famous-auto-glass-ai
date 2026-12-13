'use strict';
/* Founder rulings 2026-12-13: branding, business control, role custom
   permissions, reports, one-click WhatsApp, demo token no-login/no-reveal. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('./server');
const wa = require('./whatsapp');
const { can, permissionsFor } = require('./permissions');

const TOKENS = [
  { token: 'owner-t', tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner-1' },
  { token: 'tech-t', tenant_id: 'famous-auto-glass', role: 'technician', user_id: 'tech-1' },
  { token: 'view-t', tenant_id: 'famous-auto-glass', role: 'technician', user_id: 'view-1',
    permissions: ['leads.view'] },
  { token: 'ai-t', tenant_id: 'famous-auto-glass', role: 'ai', user_id: 'ai-1' },
];
async function withServer(fn) {
  const srv = createServer({ tokens: TOKENS });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, token, body) => {
    const res = await fetch(base + path, { method,
      headers: { 'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  try { await fn(call); } finally { srv.close(); }
}
const LEAD = { provider_call_id: 'c1', caller_phone: '+16475550123',
  customer_name: 'Maria G', city: 'Toronto', vehicle_year: 2019,
  vehicle_make: 'Toyota', vehicle_model: 'Corolla',
  service_needed: 'Windshield replacement', glass_position: 'windshield',
  damage_type: 'Long crack', vin: '2T1BURHE0JC123456', vin_status: 'verified',
  paying: 'customer_himself', mobile_service: true,
  summary_two_lines_plain: 'Windshield cracked. Wants quotation.' };

test('permissions: owner all, technician simple, custom override, ai only calls.create', () => {
  assert.equal(can({ role: 'owner' }, 'reports.view'), true);
  assert.equal(can({ role: 'technician' }, 'reports.view'), false);
  assert.equal(can({ role: 'technician' }, 'quotes.send'), true);
  assert.deepEqual(permissionsFor({ role: 'technician', permissions: ['leads.view'] }), ['leads.view']);
  assert.deepEqual(permissionsFor({ role: 'ai' }), ['calls.create']);
});

test('whatsapp texts: team summary has VIN, customer quote has no VIN/price promise insurance', () => {
  const lead = { customer_name: 'Maria G', customer_phone: '+16475550123',
    vehicle_year: 2019, vehicle_make: 'Toyota', vehicle_model: 'Corolla',
    service_needed: 'Windshield replacement', vehicle_vin: '2T1BURHE0JC123456',
    vehicle_vin_status: 'verified', paying: 'insurance', city: 'Toronto' };
  assert.match(wa.teamSummaryText(lead), /VIN: …3456 \(full VIN on technician screen\) \(customer confirmed\)/);
  const q = wa.quoteTemplateText(lead, 300);
  assert.doesNotMatch(q, /2T1BURHE|\$300|\$0/);
  assert.match(wa.waLink('+1 647-555-0123', 'hi there'), /^https:\/\/wa\.me\/16475550123\?text=hi%20there$/);
});

test('api: me/reports/calls/whatsapp + custom permission enforced', async () => {
  await withServer(async (call) => {
    const created = await call('POST', '/calls', 'ai-t', LEAD);
    assert.equal(created.status, 201);
    const leadId = created.json.lead.id;
    const me = await call('GET', '/me', 'owner-t');
    assert.equal(me.json.business.name, 'Famous Auto Glass');
    assert.ok(me.json.permissions.some((p) => p.key === 'settings.manage'));
    assert.equal((await call('GET', '/reports/summary', 'owner-t')).json.leads_total, 1);
    assert.equal((await call('GET', '/reports/summary', 'tech-t')).status, 403);
    assert.equal((await call('GET', '/calls', 'tech-t')).json.calls.length, 1);
    assert.equal((await call('GET', '/leads', 'ai-t')).status, 403);
    // custom view-only user: can see, cannot quote/status
    assert.equal((await call('GET', '/leads', 'view-t')).status, 200);
    assert.equal((await call('PATCH', `/leads/${leadId}/status`, 'view-t', { status: 'CONTACTED' })).status, 403);
    const w = await call('GET', `/leads/${leadId}/whatsapp?price_cad=300`, 'tech-t');
    assert.match(w.json.team_forward_url, /^https:\/\/wa\.me\/\?text=/);
    assert.match(w.json.customer_whatsapp_url, /^https:\/\/wa\.me\/16475550123\?text=/);
    assert.match(decodeURIComponent(w.json.customer_whatsapp_url), /\$300\.00/);
    assert.doesNotMatch(w.json.customer_quote_text, /2T1BURHE/);
    await call('PATCH', `/leads/${leadId}/status`, 'tech-t', { status: 'CONTACTED' });
    const quote = await call('POST', `/leads/${leadId}/quote`, 'tech-t',
      { price_cad: 300, sent_via: 'whatsapp' });
    assert.equal(quote.json.delivery, 'whatsapp_link_ready'); // honest: not sent
    assert.match(quote.json.customer_whatsapp_url, /^https:\/\/wa\.me\//);
  });
});

test('demo token: no login, honest 503 unconfigured, generic response configured', async () => {
  await withServer(async (call) => {
    delete process.env.DEMO_VOICE_URL;
    assert.equal((await call('POST', '/demo/token', null, {})).status, 503);
    process.env.DEMO_VOICE_URL = 'wss://voice.example.com';
    process.env.DEMO_VOICE_KEY = 'k'; process.env.DEMO_VOICE_SECRET = 's';
    const r = await call('POST', '/demo/token', null, {});
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['token', 'url']);
    assert.doesNotMatch(JSON.stringify(r.json), /livekit/i);
    delete process.env.DEMO_VOICE_URL; delete process.env.DEMO_VOICE_KEY;
    delete process.env.DEMO_VOICE_SECRET;
  });
});
