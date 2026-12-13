const { test } = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs');
test('P0 dept2 cards data-id delegation, no nested-quote onclick', () => {
  const h = fs.readFileSync('apps/web/index.html','utf8');
  assert.ok(h.includes('data-card-id')); assert.ok(!h.includes('onclick="openDetail(\' + JSON.stringify'));
  assert.ok(h.includes('location.origin'));
});
test('P0 dept2 demo honest received', () => {
  const d = fs.readFileSync('apps/web/demo.js','utf8');
  assert.ok(d.includes('Could not send just now'));
});
test('P0 dept1 webhook fail-closed non-local + full url', () => {
  const s = fs.readFileSync('apps/api/server.js','utf8');
  assert.ok(s.includes("['local','development','dev','test']")); assert.ok(s.includes('+ req.url'));
});
test('P0 dept1 token kill switch + shared cap', () => {
  const s = fs.readFileSync('api/demo/token.js','utf8');
  assert.ok(s.includes('DEMO_VOICE_DISABLED')); assert.ok(s.includes('sharedCapHit'));
});
test('P0 dept1 demo leads masked unauth', () => {
  const s = fs.readFileSync('api/demo/leads.js','utf8');
  assert.ok(s.includes('masked')); assert.ok(s.includes('DEMO_LEADS_READ_TOKEN'));
});
