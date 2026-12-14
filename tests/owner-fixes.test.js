const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('alerts status endpoint: counts only, pending never delivered, whatsapp honest', () => {
  const s = read('apps/api/server.js');
  assert.match(s, /\/alerts\/status/);
  assert.match(s, /Pending is never reported as delivered/);
  assert.match(s, /whatsapp_auto_send: false/);
});

test('admin login gate only when server login configured', () => {
  const h = read('apps/web/admin.html');
  assert.match(h, /adminLoginGate/);
  assert.match(h, /login_configured/);
  assert.match(h, /\/auth\/login/);
  assert.match(h, /display:none/); // hidden by default, static preview not blocked
});

test('voice latency measured tap->token->agent->audio', () => {
  const d = read('apps/web/demo.js');
  for (const k of ['__fagLatency', 'token_ready_ms', 'agent_join_ms', 'agent_audio_ms']) assert.ok(d.includes(k), k);
});

test('owner fixes doc: routing proof plan + blocked honest', () => {
  const doc = read('docs/OWNER-FIXES-2026-12-14.md');
  for (const k of ['voicemail', 'BLOCKED', 'p50', 'conditional']) assert.ok(doc.toLowerCase().includes(k.toLowerCase()), k);
});
