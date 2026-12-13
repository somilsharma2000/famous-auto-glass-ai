'use strict';
/**
 * Famous Auto Glass — Phase 3 local backend (no external deps).
 * Storage: node:sqlite (Node >=22). Mirrors database/schema.sql tables.
 * LOCAL ONLY: not hosted, no real customer data, no telephony wired yet.
 *
 * Auth: Bearer tokens map to {tenant_id, role, user_id} (P0 audit fix).
 * Env API_TOKENS_JSON='[{"token":"...","tenant_id":"...","role":"owner|technician|ai","user_id":"..."}]'
 * Legacy API_TOKEN = owner of tenant 'famous-auto-glass'. No token = refuse start.
 * Every query is tenant-filtered; cross-tenant lead access returns 404.
 * POST /calls is ONE atomic transaction (customer+vehicle+call+lead+
 * notification+outbox+webhook_event+audit): crash mid-way = nothing saved,
 * webhook retry then creates the lead exactly once.
 * AI price guardrail: price_promised_by_ai must be false, enforced here + DB CHECK.
 */
const http = require('node:http');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const routing = require('./routing');
const { processOutbox, leadAlertText, quoteText } = require('./outbox-worker');
const authLib = require('./auth');

const LEAD_TRANSITIONS = {
  NEW: ['CONTACTED', 'NEEDS_REVIEW', 'UNREACHABLE', 'DUPLICATE_REVIEW', 'CANCELLED'],
  CONTACTED: ['QUOTE_PENDING', 'UNREACHABLE', 'CANCELLED'],
  QUOTE_PENDING: ['QUOTE_SENT', 'APPROVED', 'DECLINED', 'CANCELLED'], // manual WhatsApp send then approval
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
// Enums mirror database/schema.sql CHECKs — local sqlite must reject what
// Postgres would reject, else migration/hosting breaks on bad rows.
const VIN_STATUS = ['verified', 'unverified', 'not_given'];
const PAYING = ['insurance', 'customer_himself', 'not_asked'];
const SENT_VIA = ['whatsapp', 'sms', 'email', 'phone'];
const str = (v, max) => typeof v === 'string' && v.length <= max;
const optStr = (v, max) => v === undefined || v === null || str(v, max);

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
      approved_by TEXT NOT NULL, delivery_status TEXT NOT NULL DEFAULT 'RECORDED_NOT_SENT', sent_at TEXT, created_at TEXT NOT NULL);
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
    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'telephony', provider_event_id TEXT NOT NULL,
      event_type TEXT NOT NULL, payload_hash TEXT, status TEXT NOT NULL DEFAULT 'PROCESSED',
      created_at TEXT NOT NULL, UNIQUE(tenant_id, provider, provider_event_id, event_type));
    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, lead_id TEXT,
      kind TEXT NOT NULL, channel TEXT NOT NULL, payload TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'PENDING', attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT, created_at TEXT NOT NULL, sent_at TEXT,
      UNIQUE(tenant_id, lead_id, kind, channel));
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, role TEXT NOT NULL
        CHECK (role IN ('owner','technician','ai')), display_name TEXT,
      created_at TEXT NOT NULL, UNIQUE(tenant_id, id));
    CREATE TABLE IF NOT EXISTS customer_activity (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, customer_id TEXT,
      lead_id TEXT, event TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL,
      entity_id TEXT, detail TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
  `);
  for (const col of ["delivery_status TEXT NOT NULL DEFAULT 'RECORDED_NOT_SENT'", 'sent_at TEXT']) {
    try { db.exec(`ALTER TABLE quotes ADD COLUMN ${col}`); } catch {}
  }
  return db;
}

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

function audit(db, tenantId, actor, action, entity, entityId, detail) {
  db.prepare('INSERT INTO audit_log (tenant_id,actor,action,entity,entity_id,detail,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(tenantId, actor, action, entity, entityId || null, JSON.stringify(detail || {}), now());
}

function leadRow(db, leadId, tenantId) {
  const r = db.prepare(`SELECT leads.*, customers.name AS customer_name,
      customers.phone AS customer_phone, customers.email AS customer_email,
      vehicles.year AS vehicle_year, vehicles.make AS vehicle_make,
      vehicles.model AS vehicle_model, vehicles.vin AS vehicle_vin,
      vehicles.vin_status AS vehicle_vin_status, vehicles.features AS vehicle_features
    FROM leads
    LEFT JOIN customers ON customers.id = leads.customer_id AND customers.tenant_id = leads.tenant_id
    LEFT JOIN vehicles ON vehicles.id = leads.vehicle_id AND vehicles.tenant_id = leads.tenant_id
    WHERE leads.id=? AND leads.tenant_id=?`).get(leadId, tenantId);
  if (!r) return null;
  return { ...r, mobile_service: r.mobile_service === null ? null : !!r.mobile_service,
    price_promised_by_ai: !!r.price_promised_by_ai, is_demo: !!r.is_demo,
    missing_fields: JSON.parse(r.missing_fields),
    vehicle_features: JSON.parse(r.vehicle_features || '{}') };
}

function createServer({ dbPath, token, tokens, _testFailAfterCallInsert } = {}) {
  const db = openDb(dbPath);
  let tokenList = tokens || null;
  if (!tokenList && process.env.API_TOKENS_JSON) {
    try { tokenList = JSON.parse(process.env.API_TOKENS_JSON); } catch { tokenList = []; }
  }
  if (!tokenList) {
    const t = token || process.env.API_TOKEN || '';
    tokenList = t ? [{ token: t, tenant_id: 'famous-auto-glass', role: 'owner', user_id: 'owner-local' }] : [];
  }

  function send(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json',
      'access-control-allow-origin': process.env.ALLOWED_ORIGIN || '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' });
    res.end(body);
  }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      let data = '';
      req.on('data', (c) => { data += c; if (data.length > 1e6) { reject(new Error('too_large')); req.destroy(); } });
      req.on('end', () => {
        if (!data) return resolve({});
        try { resolve(JSON.parse(data)); } catch { reject(new Error('bad_json')); }
      });
      req.on('error', reject);
    });
  }
  function authOf(req) {
    const h = req.headers.authorization || '';
    const given = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!given) return null;
    for (const e of tokenList) {
      if (given.length === e.token.length &&
        crypto.timingSafeEqual(Buffer.from(given), Buffer.from(e.token))) {
        return { tenant_id: e.tenant_id, role: e.role, user_id: e.user_id };
      }
    }
    return authLib.verifySession(given, process.env.SESSION_SECRET || '');
  }
  const loginAttempts = new Map(); // ip -> [timestamps], brute-force brake

  routing.setOutcomeRecorder((body, outcome, extra) => {
    try { audit(db, 'famous-auto-glass', 'telephony', 'call_outcome', 'call',
      body.CallSid || null, { outcome, ...extra }); } catch {}
  });
  async function handleVoice(req, res, path) {
    const raw = await new Promise((resolve) => { let d = '';
      req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
      req.on('end', () => resolve(d)); req.on('error', () => resolve('')); });
    const params = Object.fromEntries(new URLSearchParams(raw));
    // Twilio signature verify when token configured (required in production).
    if (process.env.TWILIO_AUTH_TOKEN) {
      const url = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '') + path;
      const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
      const expected = crypto.createHmac('sha1', process.env.TWILIO_AUTH_TOKEN)
        .update(data).digest('base64');
      const given = req.headers['x-twilio-signature'] || '';
      if (given.length !== expected.length ||
          !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
        res.writeHead(403, { 'content-type': 'text/plain' }); return res.end('bad signature');
      }
    }
    const shim = { type() { return this; },
      send(xml) { res.writeHead(200, { 'content-type': 'text/xml' }); res.end(xml); } };
    const rreq = { body: params };
    if (path === '/voice/incoming') return routing.handleIncomingCall(rreq, shim);
    if (path === '/voice/human-result') return routing.handleHumanResult(rreq, shim);
    if (path === '/voice/human-screen') return routing.handleHumanScreen(rreq, shim);
    if (path === '/voice/human-screen-result') return routing.handleHumanScreenResult(rreq, shim);
    if (path === '/voice/ai-result') return routing.handleAiResult(rreq, shim);
    res.writeHead(404); return res.end();
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    if (req.method === 'OPTIONS') { // CORS preflight for local dashboard
      res.writeHead(204, { 'access-control-allow-origin': process.env.ALLOWED_ORIGIN || '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' });
      return res.end();
    }
    try {
      if (path === '/health' && req.method === 'GET') {
        return send(res, 200, { ok: true, service: 'famous-auto-glass-api',
          mode: process.env.APP_MODE || 'local', storage: 'sqlite',
          recording: false, login_configured: !!(authLib.loadUsers().length && process.env.SESSION_SECRET),
          email_configured: !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.ALERT_EMAIL_TO) });
      }
      if (path === '/auth/login' && req.method === 'POST') {
        const users = authLib.loadUsers();
        if (!users.length || !process.env.SESSION_SECRET) {
          return send(res, 503, { error: 'login not configured' });
        }
        const ip = req.socket.remoteAddress || 'unknown';
        const recent = (loginAttempts.get(ip) || []).filter((t) => Date.now() - t < 15 * 60e3);
        if (recent.length >= 10) return send(res, 429, { error: 'too many login attempts, wait' });
        const b = await readBody(req);
        const user = users.find((u) => u.username === b.username);
        if (!user || !authLib.verifyPassword(String(b.password || ''), user.password_hash)) {
          recent.push(Date.now()); loginAttempts.set(ip, recent);
          return send(res, 401, { error: 'wrong username or password' });
        }
        return send(res, 200, { session: authLib.signSession(user, process.env.SESSION_SECRET),
          role: user.role, user_id: user.user_id });
      }
      if (path.startsWith('/voice/') && req.method === 'POST') {
        return handleVoice(req, res, path);
      }
      const auth = authOf(req);
      if (!auth) return send(res, 401, { error: 'unauthorized' });

      // POST /calls — atomic transaction, idempotent by provider_call_id.
      // Roles: ai/owner may create; technician may not fabricate calls.
      if (path === '/calls' && req.method === 'POST') {
        if (!['ai', 'owner'].includes(auth.role)) {
          return send(res, 403, { error: 'role cannot create calls' });
        }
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
        // Type/enum/length validation (audit 2026-12-13): garbage types or
        // schema-invalid enums must 400 here, not explode at Postgres time.
        const bad = (f) => send(res, 400, { error: `invalid ${f}` });
        if (!str(b.provider_call_id, 200) || !str(b.caller_phone, 32)) return bad('provider_call_id/caller_phone');
        if (!optStr(b.customer_name, 120) || !optStr(b.email, 254) || !optStr(b.city, 120) ||
            !optStr(b.service_needed, 80) || !optStr(b.glass_position, 80) ||
            !optStr(b.damage_type, 120) || !optStr(b.nearest_intersection, 200) ||
            !optStr(b.summary_two_lines_plain, 500) || !optStr(b.language, 20) ||
            !optStr(b.intent, 40) || !optStr(b.source, 60) || !optStr(b.provider, 40) ||
            !optStr(b.vehicle_make, 60) || !optStr(b.vehicle_model, 60) ||
            !optStr(b.vehicle_trim, 60) || !optStr(b.call_outcome, 40) ||
            !optStr(b.call_started_at_utc, 40) || !optStr(b.call_ended_at_utc, 40)) return bad('text field');
        if (b.is_demo !== undefined && typeof b.is_demo !== 'boolean') return bad('is_demo');
        if (b.vin_status && !VIN_STATUS.includes(b.vin_status)) return bad('vin_status');
        if (b.paying && !PAYING.includes(b.paying)) return bad('paying');
        if (b.vin && !(typeof b.vin === 'string' && /^[A-HJ-NPR-Z0-9]{17}$/i.test(b.vin))) return bad('vin');
        if (b.vehicle_year !== undefined && b.vehicle_year !== null &&
            !(Number.isInteger(b.vehicle_year) && b.vehicle_year >= 1980 && b.vehicle_year <= 2100)) return bad('vehicle_year');
        if (b.missing_fields !== undefined &&
            !(Array.isArray(b.missing_fields) && b.missing_fields.every((x) => str(x, 60)))) return bad('missing_fields');
        if (b.features !== undefined &&
            !(b.features && typeof b.features === 'object' && !Array.isArray(b.features))) return bad('features');
        if (b.mobile_service !== undefined && b.mobile_service !== null &&
            typeof b.mobile_service !== 'boolean') return bad('mobile_service');
        const T = auth.tenant_id;
        const t = now();
        let result;
        db.exec('BEGIN IMMEDIATE');
        try {
          // webhook ledger: same provider event again = dedupe, no double work
          const seen = db.prepare(`SELECT id FROM webhook_events
            WHERE tenant_id=? AND provider=? AND provider_event_id=? AND event_type='call_completed'`)
            .get(T, b.provider || 'telephony', b.provider_call_id);
          const existing = db.prepare(
            'SELECT * FROM calls WHERE tenant_id=? AND provider_call_id=?')
            .get(T, b.provider_call_id);
          if (existing) {
            const lead = db.prepare('SELECT id FROM leads WHERE tenant_id=? AND call_id=?')
              .get(T, existing.id);
            if (lead) {
              db.exec('COMMIT');
              return send(res, 200, { duplicate: true, call_id: existing.id,
                lead: leadRow(db, lead.id, T) });
            }
            // Recovery: call exists but lead missing (pre-transaction crash
            // legacy) — fall through and create the lead for THIS call,
            // never report duplicate-without-lead (P0 data-loss fix).
          }
          let cust = db.prepare('SELECT * FROM customers WHERE tenant_id=? AND phone=?')
            .get(T, b.caller_phone);
          if (!cust) {
            cust = { id: id() };
            db.prepare('INSERT INTO customers (id,tenant_id,name,phone,email,city,created_at) VALUES (?,?,?,?,?,?,?)')
              .run(cust.id, T, b.customer_name || null, b.caller_phone, b.email || null, b.city || null, t);
          }
          if (cust.id && (b.customer_name || b.email || b.city)) {
            // Repeat caller: refresh contact details, never keep stale blanks.
            db.prepare(`UPDATE customers SET name=COALESCE(?,name), email=COALESCE(?,email),
              city=COALESCE(?,city) WHERE id=? AND tenant_id=?`)
              .run(b.customer_name || null, b.email || null, b.city || null, cust.id, T);
          }
          let vehicleId = null;
          if (b.vehicle_year || b.vehicle_make || b.vehicle_model || b.vin) {
            vehicleId = id();
            db.prepare(`INSERT INTO vehicles (id,tenant_id,customer_id,year,make,model,trim,vin,vin_status,features,created_at)
              VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(vehicleId, T, cust.id, b.vehicle_year || null,
              b.vehicle_make || null, b.vehicle_model || null, b.vehicle_trim || null,
              b.vin || null, b.vin_status || 'not_given',
              JSON.stringify(b.features || {}), t);
          }
          const callId = existing ? existing.id : id();
          if (!existing) {
            db.prepare(`INSERT INTO calls (id,tenant_id,provider_call_id,caller_phone,source,outcome,language,started_at,ended_at,created_at)
              VALUES (?,?,?,?,?,?,?,?,?,?)`).run(callId, T, b.provider_call_id, b.caller_phone,
              b.source || 'voice_ai_after_hours', b.call_outcome || null,
              b.language || 'en-CA', b.call_started_at_utc || null, b.call_ended_at_utc || null, t);
            if (_testFailAfterCallInsert) throw new Error('simulated_crash_after_call_insert');
          }
          const leadId = id();
          db.prepare(`INSERT INTO leads (id,tenant_id,call_id,customer_id,vehicle_id,status,intent,service_needed,
            glass_position,damage_type,city,nearest_intersection,mobile_service,paying,urgency_class,
            summary_two_lines,missing_fields,price_promised_by_ai,is_demo,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(leadId, T, callId, cust.id, vehicleId,
            'NEW', b.intent || 'quotation', b.service_needed || null, b.glass_position || null,
            b.damage_type || null, b.city || null, b.nearest_intersection || null,
            b.mobile_service === undefined || b.mobile_service === null ? null : (b.mobile_service ? 1 : 0),
            b.paying || null, b.urgency_class || 'normal', b.summary_two_lines_plain || null,
            JSON.stringify(b.missing_fields || []), 0, b.is_demo ? 1 : 0, t, t);
          db.prepare(`INSERT INTO notifications (id,tenant_id,lead_id,channel,status,created_at)
            VALUES (?,?,?,?,'PENDING',?)`).run(id(), T, leadId, 'dashboard', t);
          const alertMsg = leadAlertText({ summary_two_lines: b.summary_two_lines_plain,
            customer_name: b.customer_name, customer_phone: b.caller_phone,
            city: b.city, urgency_class: b.urgency_class });
          db.prepare(`INSERT INTO outbox (id,tenant_id,lead_id,kind,channel,payload,status,created_at)
            VALUES (?,?,?,'lead_alert','email',?,'PENDING',?)
            ON CONFLICT(tenant_id,lead_id,kind,channel) DO NOTHING`)
            .run(id(), T, leadId, JSON.stringify({ urgency: b.urgency_class || 'normal',
              subject: alertMsg.subject, text: alertMsg.text }), t);
          if (!seen) {
            db.prepare(`INSERT INTO webhook_events (id,tenant_id,provider,provider_event_id,event_type,payload_hash,status,created_at)
              VALUES (?,?,?,?,'call_completed',?,'PROCESSED',?)`)
              .run(id(), T, b.provider || 'telephony', b.provider_call_id,
                crypto.createHash('sha256').update(JSON.stringify(b)).digest('hex'), t);
          }
          db.prepare(`INSERT INTO customer_activity (id,tenant_id,customer_id,lead_id,event,detail,created_at)
            VALUES (?,?,?,?, 'lead_created', ?, ?)`)
            .run(id(), T, cust.id, leadId, JSON.stringify({ urgency: b.urgency_class || 'normal' }), t);
          audit(db, T, auth.user_id, 'lead_created', 'lead', leadId, { urgency: b.urgency_class || 'normal' });
          result = { callId, leadId, recovered: !!existing };
          db.exec('COMMIT');
        } catch (e) {
          try { db.exec('ROLLBACK'); } catch {}
          throw e; // nothing partial survives; provider retry is safe
        }
        return send(res, 201, { duplicate: false, recovered: result.recovered,
          call_id: result.callId, lead: leadRow(db, result.leadId, T) });
      }

      // GET /leads?status=NEW
      if (path === '/leads' && req.method === 'GET') {
        if (!['owner', 'technician'].includes(auth.role)) {
          return send(res, 403, { error: 'role cannot list leads' });
        }
        const status = url.searchParams.get('status');
        const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 100));
        const rows = status
          ? db.prepare('SELECT id FROM leads WHERE tenant_id=? AND status=? ORDER BY created_at DESC LIMIT ?').all(auth.tenant_id, status, limit)
          : db.prepare('SELECT id FROM leads WHERE tenant_id=? ORDER BY created_at DESC LIMIT ?').all(auth.tenant_id, limit);
        return send(res, 200, { leads: rows.map((r) => leadRow(db, r.id, auth.tenant_id)) });
      }

      const mStatus = path.match(/^\/leads\/([^/]+)\/status$/);
      if (mStatus && req.method === 'PATCH') {
        if (!['owner', 'technician'].includes(auth.role)) {
          return send(res, 403, { error: 'role cannot change lead status' });
        }
        const b = await readBody(req);
        const lead = leadRow(db, mStatus[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        const allowed = LEAD_TRANSITIONS[lead.status] || [];
        if (!allowed.includes(b.status)) {
          return send(res, 409, { error: `invalid transition ${lead.status} -> ${b.status}`,
            allowed });
        }
        const upd = db.prepare('UPDATE leads SET status=?, updated_at=? WHERE id=? AND tenant_id=? AND status=?')
          .run(b.status, now(), lead.id, auth.tenant_id, lead.status);
        if (!upd.changes) return send(res, 409, { error: 'status changed concurrently, reload' });
        audit(db, auth.tenant_id, auth.user_id, 'lead_status', 'lead', lead.id,
          { from: lead.status, to: b.status });
        return send(res, 200, { lead: leadRow(db, lead.id, auth.tenant_id) });
      }

      const mQuote = path.match(/^\/leads\/([^/]+)\/quote$/);
      if (mQuote && req.method === 'POST') {
        // Price is technician-only: the AI role can never quote (audit fix).
        if (!['owner', 'technician'].includes(auth.role)) {
          return send(res, 403, { error: 'role cannot send quotations' });
        }
        const b = await readBody(req);
        const lead = leadRow(db, mQuote[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        // Technician types only the price; AI price promise is impossible here.
        if (b.sent_via && !SENT_VIA.includes(b.sent_via)) {
          return send(res, 400, { error: 'invalid sent_via' });
        }
        if (!optStr(b.tax_note, 200)) return send(res, 400, { error: 'invalid tax_note' });
        const price = Number(b.price_cad);
        if (!Number.isFinite(price) || price <= 0 || price > 100000) {
          return send(res, 400, { error: 'price_cad must be a positive amount' });
        }
        // approved_by comes from authenticated identity, NEVER body text
        // (P0 audit: body approved_by could be spoofed). Body value ignored.
        if (!['CONTACTED', 'QUOTE_PENDING'].includes(lead.status)) {
          return send(res, 409, { error: `cannot quote from status ${lead.status}` });
        }
        const quoteId = id();
        let result = 'recorded_not_sent';
        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(`INSERT INTO quotes (id,tenant_id,lead_id,price_cents,currency,tax_note,sent_via,approved_by,created_at)
            VALUES (?,?,?,?,?,?,?,?,?)`).run(quoteId, auth.tenant_id, lead.id, Math.round(price * 100),
            'CAD', b.tax_note || null, b.sent_via || null, auth.user_id, now());
          // Honest delivery: queue email only if customer email + sent_via=email.
          // Lead stays QUOTE_PENDING until worker confirms provider send.
          let delivery = 'recorded_not_sent';
          if (b.sent_via === 'email' && lead.customer_email) {
            const qm = quoteText(lead, { price_cents: Math.round(price * 100), tax_note: b.tax_note });
            db.prepare(`INSERT INTO outbox (id,tenant_id,lead_id,kind,channel,payload,status,created_at)
              VALUES (?,?,?,'quote_send','email',?,'PENDING',?)
              ON CONFLICT(tenant_id,lead_id,kind,channel) DO UPDATE SET payload=excluded.payload, status='PENDING'`)
              .run(id(), auth.tenant_id, lead.id, JSON.stringify({ to: lead.customer_email,
                subject: qm.subject, text: qm.text, quote_id: quoteId }), now());
            db.prepare("UPDATE quotes SET delivery_status='QUEUED' WHERE id=?").run(quoteId);
            delivery = 'queued_email';
          }
          db.prepare("UPDATE leads SET status='QUOTE_PENDING', updated_at=? WHERE id=? AND tenant_id=?")
            .run(now(), lead.id, auth.tenant_id);
          audit(db, auth.tenant_id, auth.user_id, 'quote_recorded', 'quote', quoteId,
            { lead_id: lead.id, delivery });
          result = delivery;
          db.exec('COMMIT');
        } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
        return send(res, 201, { quote_id: quoteId, price_cad: price, approved_by: auth.user_id,
          delivery: result, lead: leadRow(db, lead.id, auth.tenant_id) });
      }

      if (path === '/outbox/process' && req.method === 'POST') {
        if (auth.role !== 'owner') return send(res, 403, { error: 'owner only' });
        return send(res, 200, await processOutbox(db));
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      if (e.message === 'bad_json') return send(res, 400, { error: 'invalid JSON' });
      if (e.message === 'too_large') return send(res, 413, { error: 'body too large' });
      return send(res, 500, { error: 'internal' });
    }
  });
  server.db = db;
  return server;
}

if (require.main === module) {
  if (!process.env.API_TOKEN && !process.env.API_TOKENS_JSON) {
    console.error('API_TOKEN or API_TOKENS_JSON env required — refusing to start without auth.');
    process.exit(1);
  }
  const port = Number(process.env.PORT || 8787);
  createServer({ dbPath: process.env.DB_PATH || 'famous-auto-glass.db' })
    .listen(port, () => console.log(`local api on http://localhost:${port} (local only)`));
}

module.exports = { createServer, LEAD_TRANSITIONS };
