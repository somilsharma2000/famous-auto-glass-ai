'use strict';
/**
 * E2E journey (local only): call -> lead -> contacted -> quote -> approved -> closed
 * + duplicate call + unauthorized + lead-creation timing.
 * Run: node tests/e2e-journey.js   (exit 1 on any FAIL)
 * Uses temp DB file + test token; no external services, no real customer data.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../apps/api/server');

const TOKEN = 'e2e-test-token-not-a-real-secret';
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
}

async function main() {
  const dbPath = path.join(os.tmpdir(), `fag-e2e-${Date.now()}.db`);
  const server = createServer({ dbPath, token: TOKEN });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, token = TOKEN) => {
    const res = await fetch(base + p, {
      method,
      headers: { 'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json().catch(() => ({})),
      cors: res.headers.get('access-control-allow-origin') };
  };

  try {
    // 1. Health + CORS (dashboard on another port needs it)
    const h = await call('GET', '/health', undefined, null);
    check('health public, local mode', h.status === 200 && h.json.mode === 'local');
    check('CORS header for dashboard', h.cors === '*');

    // 2. Unauthorized = 0 access
    check('unauthorized GET /leads = 401',
      (await call('GET', '/leads', undefined, null)).status === 401);
    check('wrong-token POST /calls = 401',
      (await call('POST', '/calls', {}, 'wrong')).status === 401);

    // 3. Simulated AI call ends -> lead saved (timed, gate <60s)
    const payload = {
      provider_call_id: 'E2E_CALL_001', caller_phone: '+16475550199',
      customer_name: 'E2E Customer', email: 'e2e@example.com', city: 'Scarborough',
      nearest_intersection: 'Kennedy Rd & Lawrence Ave',
      vehicle_year: 2021, vehicle_make: 'Honda', vehicle_model: 'Civic',
      service_needed: 'Windshield Replacement', glass_position: 'windshield',
      damage_type: 'crack spreading', mobile_service: true, paying: 'customer_himself',
      urgency_class: 'high_priority', language: 'en-CA', is_demo: true,
      price_promised_by_ai: false,
      summary_two_lines_plain: 'Cracked windshield, 2021 Civic, Scarborough. Mobile service, paying self.',
    };
    const t0 = Date.now();
    const created = await call('POST', '/calls', payload);
    const leadMs = Date.now() - t0;
    check('call -> lead created (201, NEW)',
      created.status === 201 && created.json.lead.status === 'NEW');
    check('lead saved fast (<60s gate)', leadMs < 60000, `${leadMs}ms`);
    check('AI price promise flag false', created.json.lead.price_promised_by_ai === false);
    const leadId = created.json.lead.id;

    // 4. Dashboard read: joined customer/vehicle fields present
    const leads = await call('GET', '/leads');
    const card = leads.json.leads.find((l) => l.id === leadId);
    check('dashboard GET /leads has card fields',
      !!card && card.customer_name === 'E2E Customer' &&
      card.vehicle_make === 'Honda' && card.customer_phone === '+16475550199');

    // 5. Duplicate call webhook = same lead, still 1 record
    const dup = await call('POST', '/calls', payload);
    const after = await call('GET', '/leads');
    check('duplicate call -> duplicate:true, 1 lead only',
      dup.status === 200 && dup.json.duplicate === true &&
      after.json.leads.length === 1 && after.json.leads[0].id === leadId);

    // 6. Journey: contacted -> quote (technician price) -> approved -> closed
    const contacted = await call('PATCH', `/leads/${leadId}/status`, { status: 'CONTACTED' });
    check('NEW -> CONTACTED', contacted.status === 200 &&
      contacted.json.lead.status === 'CONTACTED');

    const badJump = await call('PATCH', `/leads/${leadId}/status`, { status: 'CLOSED' });
    check('invalid jump CONTACTED -> CLOSED rejected 409', badJump.status === 409);

    const quote = await call('POST', `/leads/${leadId}/quote`,
      { price_cad: 420, approved_by: 'technician', sent_via: 'whatsapp' });
    check('quote saved, status QUOTE_PENDING (not falsely sent)', quote.status === 201 &&
      quote.json.lead.status === 'QUOTE_PENDING' && quote.json.price_cad === 420);

    const approved = await call('PATCH', `/leads/${leadId}/status`, { status: 'APPROVED' });
    check('QUOTE_SENT -> APPROVED (job booked)', approved.status === 200 &&
      approved.json.lead.status === 'APPROVED');

    const closed = await call('PATCH', `/leads/${leadId}/status`, { status: 'CLOSED' });
    check('APPROVED -> CLOSED (done)', closed.status === 200 &&
      closed.json.lead.status === 'CLOSED');

    // 7. Side records: notification + audit trail exist
    const n = server.db.prepare('SELECT COUNT(*) c FROM notifications').get().c;
    const a = server.db.prepare('SELECT COUNT(*) c FROM audit_log').get().c;
    check('notification + audit rows written', n >= 1 && a >= 4, `notifications=${n} audit=${a}`);
  } finally {
    server.close();
    try { fs.unlinkSync(dbPath); } catch { /* temp cleanup best-effort */ }
  }

  console.log(`\nE2E journey: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('E2E crashed:', e); process.exit(1); });
