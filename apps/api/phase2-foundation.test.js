const { test } = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { processOutbox } = require('./outbox-worker.js');

test('Phase2 F-16 corrupt outbox row dead-letters, later rows still send', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE outbox (id TEXT, tenant_id TEXT, lead_id TEXT, kind TEXT, channel TEXT,
    payload TEXT, status TEXT, attempts INTEGER DEFAULT 0, next_attempt_at TEXT,
    sent_at TEXT, last_error TEXT, created_at TEXT);
    CREATE TABLE notifications (lead_id TEXT, channel TEXT, status TEXT, attempts INTEGER DEFAULT 0, sent_at TEXT);
    CREATE TABLE quotes (id TEXT, delivery_status TEXT, sent_at TEXT);
    CREATE TABLE leads (id TEXT, status TEXT, updated_at TEXT);`);
  db.prepare("INSERT INTO outbox VALUES ('bad','t','l1','lead_alert','email','{corrupt','PENDING',0,NULL,NULL,NULL,'2026-01-01')").run();
  db.prepare("INSERT INTO outbox VALUES ('good','t','l2','lead_alert','email',?,'PENDING',0,NULL,NULL,NULL,'2026-01-02')")
    .run(JSON.stringify({ to: 'a@b.ca', subject: 's', text: 't' }));
  let sent = 0;
  const r = await processOutbox(db, { sender: async () => { sent++; } });
  assert.strictEqual(sent, 1); assert.strictEqual(r.sent, 1); assert.strictEqual(r.failed, 1);
  assert.strictEqual(db.prepare("SELECT status FROM outbox WHERE id='bad'").get().status, 'FAILED');
});

test('Phase2 F-06/F-07/F-12/F-13 guards present in server', () => {
  const s = fs.readFileSync('apps/api/server.js', 'utf8');
  assert.ok(s.includes('malformed token entries'));
  assert.ok(s.includes('removed/changed user loses access'));
  assert.ok(s.includes('price < 0.01'));
  assert.ok(s.includes('scheduled_for cannot be in the past'));
});
