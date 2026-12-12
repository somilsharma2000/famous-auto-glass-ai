'use strict';
/**
 * Famous Auto Glass — Phase 3 local backend (no external deps).
 * Storage: node:sqlite (Node >=22). Mirrors database/schema.sql tables.
 * LOCAL ONLY: not hosted, no real customer data, no telephony wired yet.
 *
 * Auth: Bearer token from env API_TOKEN. If API_TOKEN is unset the server
 * refuses to start in production mode; tests inject a token explicitly.
 * AI price guardrail: price_promised_by_ai must be false, enforced here + DB CHECK.
 */
const http = require('node:http');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const LEAD_TRANSITIONS = {
  NEW: ['CONTACTED', 'NEEDS_REVIEW', 'UNREACHABLE', 'DUPLICATE_REVIEW', 'CANCELLED'],
  CONTACTED: ['QUOTE_PENDING', 'UNREACHABLE', 'CANCELLED'],
  QUOTE_PENDING: ['QUOTE_SENT', 'CANCELLED'],
  QUOTE_SENT: ['APPROVED', 'DECLINED'],
  APPROVED: ['CLOSED'],
  DECLINED: ['CLOSED'],
  NEEDS_REVIEW: ['NEW', 'CANCELLED'],
  UNREACHABLE: ['CONTACTED', 'CLOSED'],
  DUPLICATE_REVIEW: ['CLOSED'],
  CLOSED: [],
  CANCELLED: [],
};
const URGENCY = ['normal', 'high_priority', 'accident_related', 'critical_safety'];

function openDb(path) {
  const db = new DatabaseSync(path || ':memory:');
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      name TEXT, phone TEXT NOT NULL, email TEXT, city TEXT,
      created_at TEXT NOT NULL, UNIQUE(tenant_id, phone));
    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      customer_id TEXT, year INTEGER, make TEXT, model TEXT, trim TEXT,
      vin TEXT, vin_status TEXT NOT NULL DEFAULT 'not_given',
      features TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      provider_call_id TEXT NOT NULL, caller_phone TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'voice_ai_after_hours', outcome TEXT,
      language TEXT NOT NULL DEFAULT 'en-CA', recording_url TEXT,
      started_at TEXT, ended_at TEXT, created_at TEXT NOT NULL,
      UNIQUE(tenant_id, provider_call_id));
    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      call_id TEXT, customer_id TEXT, vehicle_id TEXT,
      status TEXT NOT NULL DEFAULT 'NEW', intent TEXT NOT NULL DEFAULT 'quotation',
      service_needed TEXT, glass_position TEXT, damage_type TEXT, city TEXT,
      nearest_intersection TEXT, mobile_service INTEGER, paying TEXT,
      urgency_class TEXT NOT NULL DEFAULT 'normal', summary_two_lines TEXT,
      missing_fields TEXT NOT NULL DEFAULT '[]',
      price_promised_by_ai INTEGER NOT NULL DEFAULT 0 CHECK (price_promised_by_ai = 0),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      lead_id TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK (price_cents > 0),
      currency TEXT NOT NULL DEFAULT 'CAD', tax_note TEXT, sent_via TEXT,
      approved_by TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      lead_id TEXT NOT NULL, quote_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING_SCHEDULING',
      scheduled_for TEXT, technician TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      lead_id TEXT, channel TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING', attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT, created_at TEXT NOT NULL, sent_at TEXT);
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL,
      entity_id TEXT, detail TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
  `);
  return db;
}

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

function audit(db, actor, action, entity, entityId, detail) {
  db.prepare('INSERT INTO audit_log (actor,action,entity,entity_id,detail,created_at) VALUES (?,?,?,?,?,?)')
    .run(actor, action, entity, entityId || null, JSON.stringify(detail || {}), now());
}

function leadRow(db, leadId) {
  const r = db.prepare(`SELECT leads.*, customers.name AS customer_name,
      customers.phone AS customer_phone, customers.email AS customer_email,
      vehicles.year AS vehicle_year, vehicles.make AS vehicle_make,
      vehicles.model AS vehicle_model, vehicles.vin AS vehicle_vin,
      vehicles.vin_status AS vehicle_vin_status, vehicles.features AS vehicle_features
    FROM leads
    LEFT JOIN customers ON customers.id = leads.customer_id
    LEFT JOIN vehicles ON vehicles.id = leads.vehicle_id
    WHERE leads.id=?`).get(leadId);
  if (!r) return null;
  return { ...r, mobile_service: r.mobile_service === null ? null : !!r.mobile_service,
    price_promised_by_ai: !!r.price_promised_by_ai, is_demo: !!r.is_demo,
    missing_fields: JSON.parse(r.missing_fields),
    vehicle_features: JSON.parse(r.vehicle_features || '{}') };
}

function createServer({ dbPath, token } = {}) {
  const db = openDb(dbPath);
  const apiToken = token || process.env.API_TOKEN || '';

  function send(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' });
    res.end(body);
  }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      let data = '';
      req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
      req.on('end', () => {
        if (!data) return resolve({});
        try { resolve(JSON.parse(data)); } catch { reject(new Error('bad_json')); }
      });
      req.on('error', reject);
    });
  }
  function authed(req) {
    if (!apiToken) return false; // no token configured = nothing is authorized
    const h = req.headers.authorization || '';
    const given = h.startsWith('Bearer ') ? h.slice(7) : '';
    return given.length === apiToken.length &&
      crypto.timingSafeEqual(Buffer.from(given), Buffer.from(apiToken));
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    if (req.method === 'OPTIONS') { // CORS preflight for local dashboard
      res.writeHead(204, { 'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' });
      return res.end();
    }
    try {
      if (path === '/health' && req.method === 'GET') {
        return send(res, 200, { ok: true, service: 'famous-auto-glass-api', mode: 'local' });
      }
      if (!authed(req)) return send(res, 401, { error: 'unauthorized' });

      // POST /calls — create call + lead, idempotent by provider_call_id
      if (path === '/calls' && req.method === 'POST') {
        const b = await readBody(req);
        if (!b.provider_call_id || !b.caller_phone) {
          return send(res, 400, { error: 'provider_call_id and caller_phone required' });
        }
        if (b.price_promised_by_ai === true) {
          return send(res, 422, { error: 'price_promised_by_ai must be false' });
        }
        if (b.urgency_class && !URGENCY.includes(b.urgency_class)) {
          return send(res, 400, { error: 'invalid urgency_class' });
        }
        const existing = db.prepare('SELECT * FROM calls WHERE provider_call_id=?')
          .get(b.provider_call_id);
        if (existing) {
          const lead = db.prepare('SELECT id FROM leads WHERE call_id=?').get(existing.id);
          return send(res, 200, { duplicate: true, call_id: existing.id,
            lead: lead ? leadRow(db, lead.id) : null });
        }
        const t = now();
        // customer upsert by phone
        let cust = db.prepare('SELECT * FROM customers WHERE phone=?').get(b.caller_phone);
        if (!cust) {
          cust = { id: id() };
          db.prepare('INSERT INTO customers (id,name,phone,email,city,created_at) VALUES (?,?,?,?,?,?)')
            .run(cust.id, b.customer_name || null, b.caller_phone, b.email || null, b.city || null, t);
        }
        let vehicleId = null;
        if (b.vehicle_year || b.vehicle_make || b.vehicle_model || b.vin) {
          vehicleId = id();
          db.prepare(`INSERT INTO vehicles (id,customer_id,year,make,model,trim,vin,vin_status,features,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?)`).run(vehicleId, cust.id, b.vehicle_year || null,
            b.vehicle_make || null, b.vehicle_model || null, b.vehicle_trim || null,
            b.vin || null, b.vin_status || 'not_given',
            JSON.stringify(b.features || {}), t);
        }
        const callId = id();
        db.prepare(`INSERT INTO calls (id,provider_call_id,caller_phone,source,outcome,language,started_at,ended_at,created_at)
          VALUES (?,?,?,?,?,?,?,?,?)`).run(callId, b.provider_call_id, b.caller_phone,
          b.source || 'voice_ai_after_hours', b.call_outcome || null,
          b.language || 'en-CA', b.call_started_at_utc || null, b.call_ended_at_utc || null, t);
        const leadId = id();
        db.prepare(`INSERT INTO leads (id,call_id,customer_id,vehicle_id,status,intent,service_needed,
          glass_position,damage_type,city,nearest_intersection,mobile_service,paying,urgency_class,
          summary_two_lines,missing_fields,price_promised_by_ai,is_demo,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(leadId, callId, cust.id, vehicleId,
          'NEW', b.intent || 'quotation', b.service_needed || null, b.glass_position || null,
          b.damage_type || null, b.city || null, b.nearest_intersection || null,
          b.mobile_service === undefined || b.mobile_service === null ? null : (b.mobile_service ? 1 : 0),
          b.paying || null, b.urgency_class || 'normal', b.summary_two_lines_plain || null,
          JSON.stringify(b.missing_fields || []), 0, b.is_demo ? 1 : 0, t, t);
        db.prepare(`INSERT INTO notifications (id,lead_id,channel,status,created_at)
          VALUES (?,?,?,'PENDING',?)`).run(id(), leadId, 'dashboard', t);
        audit(db, 'ai', 'lead_created', 'lead', leadId, { urgency: b.urgency_class || 'normal' });
        return send(res, 201, { duplicate: false, call_id: callId, lead: leadRow(db, leadId) });
      }

      // GET /leads?status=NEW
      if (path === '/leads' && req.method === 'GET') {
        const status = url.searchParams.get('status');
        const rows = status
          ? db.prepare('SELECT id FROM leads WHERE status=? ORDER BY created_at DESC').all(status)
          : db.prepare('SELECT id FROM leads ORDER BY created_at DESC').all();
        return send(res, 200, { leads: rows.map((r) => leadRow(db, r.id)) });
      }

      const mStatus = path.match(/^\/leads\/([^/]+)\/status$/);
      if (mStatus && req.method === 'PATCH') {
        const b = await readBody(req);
        const lead = leadRow(db, mStatus[1]);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        const allowed = LEAD_TRANSITIONS[lead.status] || [];
        if (!allowed.includes(b.status)) {
          return send(res, 409, { error: `invalid transition ${lead.status} -> ${b.status}`,
            allowed });
        }
        db.prepare('UPDATE leads SET status=?, updated_at=? WHERE id=?')
          .run(b.status, now(), lead.id);
        audit(db, b.actor || 'technician', 'lead_status', 'lead', lead.id,
          { from: lead.status, to: b.status });
        return send(res, 200, { lead: leadRow(db, lead.id) });
      }

      const mQuote = path.match(/^\/leads\/([^/]+)\/quote$/);
      if (mQuote && req.method === 'POST') {
        const b = await readBody(req);
        const lead = leadRow(db, mQuote[1]);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        // Technician types only the price; AI price promise is impossible here.
        const price = Number(b.price_cad);
        if (!Number.isFinite(price) || price <= 0 || price > 100000) {
          return send(res, 400, { error: 'price_cad must be a positive amount' });
        }
        if (!b.approved_by) {
          return send(res, 400, { error: 'approved_by (technician) required before sending' });
        }
        if (!['CONTACTED', 'QUOTE_PENDING'].includes(lead.status)) {
          return send(res, 409, { error: `cannot quote from status ${lead.status}` });
        }
        const quoteId = id();
        db.prepare(`INSERT INTO quotes (id,lead_id,price_cents,currency,tax_note,sent_via,approved_by,created_at)
          VALUES (?,?,?,?,?,?,?,?)`).run(quoteId, lead.id, Math.round(price * 100),
          'CAD', b.tax_note || null, b.sent_via || null, b.approved_by, now());
        db.prepare("UPDATE leads SET status='QUOTE_SENT', updated_at=? WHERE id=?")
          .run(now(), lead.id);
        audit(db, 'technician', 'quote_sent', 'quote', quoteId, { lead_id: lead.id });
        return send(res, 201, { quote_id: quoteId, price_cad: price,
          lead: leadRow(db, lead.id) });
      }

      return send(res, 404, { error: 'not found' });
    } catch (e) {
      if (e.message === 'bad_json') return send(res, 400, { error: 'invalid JSON' });
      return send(res, 500, { error: 'internal' });
    }
  });
  server.db = db;
  return server;
}

if (require.main === module) {
  if (!process.env.API_TOKEN) {
    console.error('API_TOKEN env required — refusing to start without auth.');
    process.exit(1);
  }
  const port = Number(process.env.PORT || 8787);
  createServer({ dbPath: process.env.DB_PATH || 'famous-auto-glass.db' })
    .listen(port, () => console.log(`local api on http://localhost:${port} (local only)`));
}

module.exports = { createServer, LEAD_TRANSITIONS };
