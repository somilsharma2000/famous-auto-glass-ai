'use strict';
/** Routing tests — run: node --test apps/api/routing.test.js
 * Logic only: NOT carrier/voicemail/live-call proof. */
const { test } = require('node:test');
const assert = require('node:assert');
const r = require('./routing');

// Toronto is EST (UTC-5) in January: 13:00Z = 08:00 Toronto.
const at = (iso) => new Date(iso);
test('shop hours boundaries 9/9 (Toronto, DST-aware Intl)', () => {
  const cases = [
    ['2026-01-05T12:59:00Z', false], // Mon 07:59
    ['2026-01-05T13:00:00Z', true],  // Mon 08:00
    ['2026-01-06T02:59:00Z', true],  // Mon 21:59
    ['2026-01-06T03:00:00Z', false], // Mon 22:00
    ['2026-01-04T14:59:00Z', false], // Sun 09:59
    ['2026-01-04T15:00:00Z', true],  // Sun 10:00
    ['2026-01-04T20:59:00Z', true],  // Sun 15:59
    ['2026-01-04T21:00:00Z', false], // Sun 16:00
    ['2026-01-03T17:00:00Z', true],  // Sat 12:00
  ];
  for (const [iso, exp] of cases) assert.equal(r.isShopHours(at(iso)), exp, iso);
});

function fakeRes() {
  return { body: null, type() { return this; }, send(b) { this.body = b; return this; } };
}
function setEnv() {
  process.env.SHOP_PHONE_NUMBER = '+16475550123';
  process.env.AI_SIP_URI = 'sip:agent@example.com';
  process.env.PUBLIC_BASE_URL = 'https://example.com';
  delete process.env.DIAL_TIMEOUT_SECONDS;
  delete process.env.HUMAN_SCREENING;
  delete process.env.API_URL; delete process.env.API_TOKEN;
}

test('dial timeout default 5 (~10s ring), env name is DIAL_TIMEOUT_SECONDS', () => {
  setEnv();
  assert.match(r.twimlRingHuman(), /timeout="5"/);
  process.env.DIAL_TIMEOUT_SECONDS = '10';
  assert.match(r.twimlRingHuman(), /timeout="10"/); // rings ~15s: documented trap
  delete process.env.DIAL_TIMEOUT_SECONDS;
});

test('press-1 screening whisper wired when HUMAN_SCREENING=press1', () => {
  setEnv(); process.env.HUMAN_SCREENING = 'press1';
  assert.match(r.twimlRingHuman(), /url="https:\/\/example\.com\/voice\/human-screen"/);
  assert.match(r.twimlHumanScreen(), /Press 1 to accept/);
  const ok = fakeRes(); r.handleHumanScreenResult({ body: { Digits: '1' } }, ok);
  assert.ok(!ok.body.includes('Hangup'));
  const no = fakeRes(); r.handleHumanScreenResult({ body: { Digits: '' } }, no);
  assert.match(no.body, /Hangup/);
  delete process.env.HUMAN_SCREENING;
});

test('voicemail (AMD machine) completed != human -> AI leg', () => {
  setEnv();
  const res = fakeRes();
  r.handleHumanResult({ body: { DialCallStatus: 'completed', AnsweredBy: 'machine_end_beep' } }, res);
  assert.match(res.body, /<Sip>/);
});

test('sorry message: callback promised ONLY when lead saved', () => {
  assert.match(r.twimlSorry(true), /will call you back/);
  assert.ok(!/will call you back/.test(r.twimlSorry(false)));
  assert.match(r.twimlSorry(false), /could not save your number/);
});

test('savePartialLead honest false without backend', async () => {
  setEnv();
  assert.equal(await r.savePartialLead({ CallSid: 'CA1', From: '+16475550123' }, 'x'), false);
});

test('savePartialLead real POST to backend when API_URL set', async () => {
  const { createServer } = require('./server');
  const srv = createServer({ dbPath: ':memory:', tokens: [
    { token: 'ai-tok', tenant_id: 'tenant-a', role: 'ai', user_id: 'ai-a' }] });
  await new Promise((res) => srv.listen(0, res));
  process.env.API_URL = `http://127.0.0.1:${srv.address().port}`;
  process.env.API_TOKEN = 'ai-tok';
  assert.equal(await r.savePartialLead({ CallSid: 'CA_partial', From: '+16475550123' }, 'ai_leg_failed'), true);
  assert.equal(srv.db.prepare('SELECT COUNT(*) c FROM leads').get().c, 1);
  // retry same CallSid: idempotent, still true, still 1 lead
  assert.equal(await r.savePartialLead({ CallSid: 'CA_partial', From: '+16475550123' }, 'ai_leg_failed'), true);
  assert.equal(srv.db.prepare('SELECT COUNT(*) c FROM leads').get().c, 1);
  srv.close(); delete process.env.API_URL; delete process.env.API_TOKEN;
});
