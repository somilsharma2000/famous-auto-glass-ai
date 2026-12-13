const { test } = require('node:test'); const assert = require('node:assert');
const { createServer } = require('./server.js');
async function withServer(env, fn) {
  const old = { ...process.env }; Object.assign(process.env, env);
  const srv = createServer({ dbPath: ':memory:', token: 't6' });
  await new Promise(r => srv.listen(0, r));
  try { await fn(`http://127.0.0.1:${srv.address().port}`); }
  finally { srv.close(); process.env = old; }
}
test('Phase6 production CORS never wildcard + CSP header', async () => {
  delete process.env.ALLOWED_ORIGIN;
  await withServer({ APP_MODE: 'production' }, async (base) => {
    const r = await fetch(base + '/health');
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'null');
    assert.ok((r.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  });
});
test('Phase6 concurrent health load 50 parallel all 200', async () => {
  await withServer({ APP_MODE: 'local' }, async (base) => {
    const rs = await Promise.all(Array.from({ length: 50 }, () => fetch(base + '/health')));
    assert.ok(rs.every(r => r.status === 200));
  });
});
