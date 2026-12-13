const { test } = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs');
const { permissionsFor, can } = require('./permissions.js');

test('Phase3 F-08 AI role cannot be widened by override', () => {
  const ai = { role: 'ai', permissions: ['settings.manage', 'quotes.send', 'leads.view'] };
  assert.deepStrictEqual(permissionsFor(ai), ['calls.create']);
  assert.strictEqual(can(ai, 'settings.manage'), false);
  // owner override still works
  assert.ok(permissionsFor({ role: 'owner', permissions: ['leads.view'] }).includes('leads.view'));
});

test('Phase3 F-13/F-11/F-15 guards present in server', () => {
  const s = fs.readFileSync('apps/api/server.js', 'utf8');
  assert.ok(s.includes("UPDATE jobs SET status='CANCELLED'"), 'cancel cascade');
  assert.ok(s.includes('DELETE FROM calls WHERE tenant_id=? AND caller_phone=?'), 'erasure calls');
  assert.ok(s.includes('PRAGMA journal_mode=WAL'));
  assert.ok(s.includes('idx_leads_tenant_status_created'));
  assert.ok(s.includes('LIMIT ? OFFSET ?'), 'pagination');
});
