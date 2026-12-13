'use strict';
process.env.LOG_LEVEL = 'silent';
const test = require('node:test'); const assert = require('node:assert');
const { createServer } = require('./server');
const { redact } = require('./logger');
async function withServer(fn) {
  process.env.DEPLOY_SHA = 'abc123testsha';
  const srv = createServer({ token: 'test-token' });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try { await fn(base); } finally { srv.close(); delete process.env.DEPLOY_SHA; }
}
test('health carries deploy_sha pin + request id + security headers', () => withServer(async (base) => {
  const r = await fetch(base + '/health'); const b = await r.json();
  assert.strictEqual(b.deploy_sha, 'abc123testsha');
  assert.ok(r.headers.get('x-request-id'));
  assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
  assert.strictEqual(r.headers.get('x-frame-options'), 'DENY');
}));
test('ready: db+auth true => 200 ready', () => withServer(async (base) => {
  const r = await fetch(base + '/ready'); const b = await r.json();
  assert.strictEqual(r.status, 200); assert.strictEqual(b.ready, true);
  assert.strictEqual(b.checks.db, true); assert.strictEqual(b.deploy_sha, 'abc123testsha');
}));
test('logger redacts secrets/PII, truncates long strings', () => {
  const o = redact({ token: 'x', phone: '416', nested: { vin: '1HG', ok: 'y'.repeat(300) } });
  assert.strictEqual(o.token, '[redacted]'); assert.strictEqual(o.phone, '[redacted]');
  assert.strictEqual(o.nested.vin, '[redacted]'); assert.ok(o.nested.ok.length <= 201);
});
test('api/health serverless returns sha, no secrets', async () => {
  process.env.DEPLOY_SHA = 'sha999';
  const handler = require('../../api/health');
  let body; const res = { setHeader() {}, status(c) { this.code = c; return this; },
    json(o) { body = o; } };
  handler({}, res);
  assert.strictEqual(res.code, 200); assert.strictEqual(body.deploy_sha, 'sha999');
  assert.ok(!JSON.stringify(body).match(/secret|token/i));
  delete process.env.DEPLOY_SHA;
});
