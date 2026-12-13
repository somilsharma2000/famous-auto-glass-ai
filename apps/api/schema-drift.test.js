// Guardian drift gate: SQLite mirror columns must exist in Postgres schema.sql
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { openDb } = require('./server.js');

test('sqlite columns all present in postgres schema.sql', () => {
  const pg = fs.readFileSync(path.join(__dirname, '../../database/schema.sql'), 'utf8');
  const db = openDb(':memory:');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  assert.ok(tables.length >= 12);
  for (const { name } of tables) {
    const cols = db.prepare(`PRAGMA table_info(${name})`).all().map(c => c.name);
    for (const col of cols) {
      assert.ok(new RegExp(`\\b${col}\\b`).test(pg), `${name}.${col} missing in schema.sql`);
    }
  }
});

test('manager role allowed in both schemas', () => {
  const pg = fs.readFileSync(path.join(__dirname, '../../database/schema.sql'), 'utf8');
  assert.match(pg, /'owner','manager','technician','ai'/);
  const db = openDb(':memory:');
  db.prepare("INSERT INTO users (id,tenant_id,role,created_at) VALUES ('u1','t','manager','2026-12-13')").run();
});

test('migration 0002 covers drift columns', () => {
  const mig = fs.readFileSync(path.join(__dirname, '../../database/migrations/0002_phase2_drift.sql'), 'utf8');
  for (const col of ['preferred_timing','message_consent','follow_up_at','knowledge_gap','callback_at','duration_sec','est_cost_cents','next_attempt_at','slug'])
    assert.ok(mig.includes(col), col);
});
