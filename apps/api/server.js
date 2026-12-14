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
const { processOutbox, leadAlertText, quoteText, startOutboxScheduler } = require('./outbox-worker');
const authLib = require('./auth');
const { can, permissionsFor, LABELS } = require('./permissions');
const wa = require('./whatsapp');
const feat = require('./features');
const { log } = require('./logger');

const LEAD_TRANSITIONS = {
  NEW: ['CONTACTED', 'QUOTE_PENDING', 'NEEDS_REVIEW', 'UNREACHABLE', 'DUPLICATE_REVIEW', 'CANCELLED'],
  CONTACTED: ['QUOTE_PENDING', 'UNREACHABLE', 'CANCELLED'],
  QUOTE_PENDING: ['QUOTE_SENT', 'APPROVED', 'DECLINED', 'UNREACHABLE', 'CANCELLED'], // manual WhatsApp send then approval
  QUOTE_SENT: ['APPROVED', 'DECLINED', 'UNREACHABLE', 'CANCELLED'],
  APPROVED: ['CLOSED', 'CANCELLED'],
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
  try { db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;'); } catch {}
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
      language TEXT NOT NULL DEFAULT 'en-CA', recording_url TEXT, transcript TEXT,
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
      preferred_timing TEXT, message_consent INTEGER, assigned_to TEXT, follow_up_at TEXT,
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
      scheduled_for TEXT, technician TEXT, assigned_user_id TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 'famous-auto-glass',
      lead_id TEXT, channel TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING', attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT, provider_message_id TEXT, dedupe_key TEXT, created_at TEXT NOT NULL, sent_at TEXT);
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
        CHECK (role IN ('owner','manager','technician','ai')), display_name TEXT, email TEXT, active INTEGER NOT NULL DEFAULT 1,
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
  for (const col of ['preferred_timing TEXT','message_consent INTEGER','assigned_to TEXT','follow_up_at TEXT']) {
    try { db.exec(`ALTER TABLE leads ADD COLUMN ${col}`); } catch {}
  }
  for (const col of ['duration_sec INTEGER','est_cost_cents INTEGER','cost_flags TEXT']) {
    try { db.exec(`ALTER TABLE calls ADD COLUMN ${col}`); } catch {}
  }
  for (const col of ['knowledge_gap INTEGER','callback_at TEXT']) {
    try { db.exec(`ALTER TABLE leads ADD COLUMN ${col}`); } catch {}
  }
  for (const col of ['next_attempt_at TEXT']) {
    try { db.exec(`ALTER TABLE outbox ADD COLUMN ${col}`); } catch {}
  }
  for (const col of ["delivery_status TEXT NOT NULL DEFAULT 'RECORDED_NOT_SENT'", 'sent_at TEXT']) {
    try { db.exec(`ALTER TABLE quotes ADD COLUMN ${col}`); } catch {}
  }
  for (const [tbl,col] of [['calls','transcript TEXT'],['jobs','assigned_user_id TEXT'],
    ['notifications','provider_message_id TEXT'],['notifications','dedupe_key TEXT'],
    ['users','email TEXT'],['users','active INTEGER NOT NULL DEFAULT 1']]) {
    try { db.exec(`ALTER TABLE ${tbl} ADD COLUMN ${col}`); } catch {}
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_leads_tenant_status_created ON leads(tenant_id,status,created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_leads_tenant_created ON leads(tenant_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_calls_tenant_created ON calls(tenant_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_tenant_lead ON jobs(tenant_id,lead_id);
    CREATE INDEX IF NOT EXISTS idx_outbox_status ON outbox(status,next_attempt_at);`);
  return db;
}

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

function audit(db, tenantId, actor, action, entity, entityId, detail) {
  db.prepare('INSERT INTO audit_log (tenant_id,actor,action,entity,entity_id,detail,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(tenantId, actor, action, entity, entityId || null, JSON.stringify(detail || {}), now());
}

function safeJson(v, fallback) { try { return JSON.parse(v || ''); } catch { return fallback; } }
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
    message_consent: r.message_consent === null || r.message_consent === undefined ? null : !!r.message_consent,
    missing_fields: safeJson(r.missing_fields, []),
    vehicle_features: safeJson(r.vehicle_features, {}) };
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
  // F-06: malformed token entries must never crash auth or widen access.
  tokenList = (Array.isArray(tokenList) ? tokenList : []).filter((e) =>
    e && typeof e.token === 'string' && e.token.length > 0 &&
    typeof e.tenant_id === 'string' && e.tenant_id &&
    ['owner', 'manager', 'technician', 'ai'].includes(e.role) &&
    typeof e.user_id === 'string' && e.user_id);

  function corsOrigin() {
    if (process.env.ALLOWED_ORIGIN) return process.env.ALLOWED_ORIGIN;
    // Phase 6: never wildcard CORS in production/hosted modes.
    return ['production','hosted','hosted-demo'].includes(process.env.APP_MODE||'') ? 'null' : '*';
  }
  function send(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json',
      'access-control-allow-origin': corsOrigin(),
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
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
      setTimeout(() => reject(new Error('body_timeout')), 10000).unref?.();
    });
  }
  function authOf(req) {
    const h = req.headers.authorization || '';
    const given = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!given) return null;
    for (const e of tokenList) {
      if (given.length === e.token.length &&
        crypto.timingSafeEqual(Buffer.from(given), Buffer.from(e.token))) {
        return { tenant_id: e.tenant_id, role: e.role, user_id: e.user_id, permissions: e.permissions || null };
      }
    }
    const sess = authLib.verifySession(given, process.env.SESSION_SECRET || '');
    if (!sess) return null;
    // F-07: removed/changed user loses access immediately, not at expiry.
    const still = authLib.loadUsers().some((u) => u.user_id === sess.user_id &&
      u.tenant_id === sess.tenant_id && u.role === sess.role);
    return still ? sess : null;
  }
  const loginAttempts = new Map(); // ip -> [timestamps], brute-force brake
  let demoDay = ''; let demoCount = 0; // global demo spend brake

  // Partial lead on drop/failure: direct DB save, idempotent by CallSid.
  // A dropped caller must never be lost because API_URL loopback is unset.
  routing.setPartialLeadSaver((body, reason) => {
    const T = 'famous-auto-glass'; const t = now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare('SELECT id FROM calls WHERE tenant_id=? AND provider_call_id=?')
        .get(T, body.CallSid);
      if (existing) {
        const lead = db.prepare('SELECT id FROM leads WHERE tenant_id=? AND call_id=?').get(T, existing.id);
        db.exec('COMMIT'); return !!lead;
      }
      let cust = db.prepare('SELECT id FROM customers WHERE tenant_id=? AND phone=?').get(T, body.From);
      if (!cust) { cust = { id: id() };
        db.prepare('INSERT INTO customers (id,tenant_id,phone,created_at) VALUES (?,?,?,?)')
          .run(cust.id, T, body.From, t); }
      const callId = id(); const leadId = id();
      db.prepare(`INSERT INTO calls (id,tenant_id,provider_call_id,caller_phone,source,outcome,created_at)
        VALUES (?,?,?,?,?,?,?)`).run(callId, T, body.CallSid, body.From,
        'voice_partial_lead', 'FAILED', t);
      db.prepare(`INSERT INTO leads (id,tenant_id,call_id,customer_id,status,intent,urgency_class,
        summary_two_lines,missing_fields,price_promised_by_ai,is_demo,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,0,0,?,?)`).run(leadId, T, callId, cust.id, 'NEW', 'callback',
        'normal', `Partial lead: call dropped/failed (${reason}). Call back.`,
        JSON.stringify(['name', 'vehicle', 'service']), t, t);
      const alertMsg = leadAlertText({ customer_phone: body.From,
        summary_two_lines: 'Missed/dropped call — please call the customer back.' });
      db.prepare(`INSERT INTO outbox (id,tenant_id,lead_id,kind,channel,payload,status,created_at)
        VALUES (?,?,?,'lead_alert','email',?,'PENDING',?)`)
        .run(id(), T, leadId, JSON.stringify({ subject: alertMsg.subject, text: alertMsg.text }), t);
      audit(db, T, 'telephony', 'partial_lead_saved', 'lead', leadId, { reason });
      db.exec('COMMIT'); return true;
    } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  });
  routing.setOutcomeRecorder((body, outcome, extra) => {
    try { audit(db, 'famous-auto-glass', 'telephony', 'call_outcome', 'call',
      body.CallSid || null, { outcome, ...extra }); } catch {}
  });
  async function handleVoice(req, res, path) {
    const raw = await new Promise((resolve) => { let d = '';
      req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
      req.on('end', () => resolve(d)); req.on('error', () => resolve('')); });
    const params = Object.fromEntries(new URLSearchParams(raw));
    // Webhook fail-closed: in production, no token / no public URL =
    // refuse. An unsigned webhook must never create leads or routing.
    const mode = process.env.APP_MODE || process.env.NODE_ENV || 'local';
    const isLocal = ['local','development','dev','test'].includes(mode);
    if (!isLocal && (!process.env.TWILIO_AUTH_TOKEN || !process.env.PUBLIC_BASE_URL)) {
      res.writeHead(503, { 'content-type': 'text/plain' });
      return res.end('webhook verification not configured');
    }
    if (process.env.TWILIO_AUTH_TOKEN) {
      const url = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '') + req.url; // full URL incl. query (F-02)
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
    const reqId = crypto.randomBytes(8).toString('hex');
    const t0 = Date.now();
    res.setHeader('x-request-id', reqId);
    res.on('finish', () => log(res.statusCode >= 500 ? 'error' : 'info', 'http_request',
      { req_id: reqId, method: req.method, path: new URL(req.url, 'http://localhost').pathname,
        status: res.statusCode, ms: Date.now() - t0 }));
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    if (req.method === 'OPTIONS') { // CORS preflight for local dashboard
      res.writeHead(204, { 'access-control-allow-origin': corsOrigin(),
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
      'cache-control': 'no-store' });
      return res.end();
    }
    try {
      if (path === '/health' && req.method === 'GET') {
        return send(res, 200, { ok: true, service: 'famous-auto-glass-api',
          deploy_sha: process.env.DEPLOY_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null,
          mode: process.env.APP_MODE || 'local', storage: 'sqlite',
          recording: false, login_configured: !!(authLib.loadUsers().length && process.env.SESSION_SECRET),
          email_configured: !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.ALERT_EMAIL_TO) });
      }
      if (path === '/ready' && req.method === 'GET') {
        // Readiness = can actually serve: DB answers + auth configured.
        // Liveness (/health) stays dumb so orchestrators don't kill on config.
        let dbOk = false; try { dbOk = db.prepare('SELECT 1 AS n').get().n === 1; } catch {}
        const checks = { db: dbOk, auth_tokens: tokenList.length > 0,
          login: !!(authLib.loadUsers().length && process.env.SESSION_SECRET) };
        const ready = checks.db && checks.auth_tokens;
        return send(res, ready ? 200 : 503, { ready, checks,
          deploy_sha: process.env.DEPLOY_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null });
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
          role: user.role, user_id: user.user_id, permissions: permissionsFor(user) });
      }

      // POST /demo/token — public client demo voice session (NO login).
      // Provider details stay server-side; response is generic {url, token}.
      // Env: DEMO_VOICE_URL, DEMO_VOICE_KEY, DEMO_VOICE_SECRET, DEMO_AGENT_NAME.
      // Not configured = 503 honest, demo page shows sample. Rate-limited.
      if (path === '/demo/token' && req.method === 'POST') {
        const ip = req.socket.remoteAddress || 'unknown';
        const recent = (loginAttempts.get('demo:' + ip) || []).filter((t) => Date.now() - t < 3600e3);
        if (recent.length >= 20) return send(res, 429, { error: 'demo limit reached, try later' });
        const vUrl = process.env.DEMO_VOICE_URL || '';
        const vKey = process.env.DEMO_VOICE_KEY || '';
        const vSecret = process.env.DEMO_VOICE_SECRET || '';
        if (!vUrl || !vKey || !vSecret) return send(res, 503, { error: 'live voice not switched on yet' });
        const day = new Date().toISOString().slice(0, 10);
        if (day !== demoDay) { demoDay = day; demoCount = 0; }
        const dailyCap = Math.max(1, parseInt(process.env.DEMO_DAILY_CAP || '200', 10) || 200);
        if (demoCount >= dailyCap) return send(res, 429, { error: 'demo limit reached for today, try tomorrow' });
        demoCount++;
        recent.push(Date.now()); loginAttempts.set('demo:' + ip, recent);
        const room = 'demo-' + crypto.randomBytes(6).toString('hex');
        const identity = 'visitor-' + crypto.randomBytes(6).toString('hex');
        const nowS = Math.floor(Date.now() / 1000);
        const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
        const payload = { iss: vKey, sub: identity, nbf: nowS, exp: nowS + 900,
          name: 'Demo visitor',
          video: { room, roomJoin: true, canPublish: true, canSubscribe: true,
            canPublishData: false, canPublishSources: ['microphone'] },
          ...(process.env.DEMO_AGENT_NAME ? { roomConfig: { agents: [
            { agentName: process.env.DEMO_AGENT_NAME }] } } : {}) };
        const unsigned = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(payload);
        const sig = crypto.createHmac('sha256', vSecret).update(unsigned).digest('base64url');
        return send(res, 200, { url: vUrl, token: unsigned + '.' + sig });
      }

      if (path.startsWith('/voice/') && req.method === 'POST') {
        return handleVoice(req, res, path);
      }
      const auth = authOf(req);
      if (!auth) return send(res, 401, { error: 'unauthorized' });

      // POST /calls — atomic transaction, idempotent by provider_call_id.
      // Roles: ai/owner may create; technician may not fabricate calls.
      if (path === '/calls' && req.method === 'POST') {
        if (!can(auth, 'calls.create')) {
          return send(res, 403, { error: 'no permission: calls.create' });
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
            !optStr(b.vehicle_trim, 60) || !optStr(b.call_outcome, 40) || !optStr(b.preferred_timing, 120) ||
            !optStr(b.call_started_at_utc, 40) || !optStr(b.call_ended_at_utc, 40)) return bad('text field');
        if (b.is_demo !== undefined && typeof b.is_demo !== 'boolean') return bad('is_demo');
        if (b.vin_status && !VIN_STATUS.includes(b.vin_status)) return bad('vin_status');
        if (b.paying && !PAYING.includes(b.paying)) return bad('paying');
        if (b.vin && !(typeof b.vin === 'string' && /^[A-HJ-NPR-Z0-9]{17}$/i.test(b.vin))) { b.vin = null; b.vin_status = 'unverified'; b.missing_fields = [...(b.missing_fields||[]), 'vin_check']; } // V7 quarantine
        if (b.vehicle_year !== undefined && b.vehicle_year !== null &&
            !(Number.isInteger(b.vehicle_year) && b.vehicle_year >= 1980 && b.vehicle_year <= 2100)) return bad('vehicle_year');
        if (b.missing_fields !== undefined &&
            !(Array.isArray(b.missing_fields) && b.missing_fields.every((x) => str(x, 60)))) return bad('missing_fields');
        if (b.features !== undefined &&
            !(b.features && typeof b.features === 'object' && !Array.isArray(b.features))) return bad('features');
        if (b.mobile_service !== undefined && b.mobile_service !== null &&
            typeof b.mobile_service !== 'boolean') return bad('mobile_service');
        if (b.message_consent !== undefined && b.message_consent !== null &&
            typeof b.message_consent !== 'boolean') return bad('message_consent');
        if (b.callback_at && Number.isNaN(Date.parse(b.callback_at))) return bad('callback_at');
        const fin = feat.assessCall(b);
        const intel = feat.classifyIntelligence(b);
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
              // V6/F-10 correction merge: newer non-empty fields win
              db.prepare(`UPDATE leads SET city=COALESCE(?,city),
                service_needed=COALESCE(?,service_needed),
                summary_two_lines=COALESCE(?,summary_two_lines),
                preferred_timing=COALESCE(?,preferred_timing),
                message_consent=COALESCE(?,message_consent), updated_at=?
                WHERE id=? AND tenant_id=?`).run(b.city||null,
                b.service_needed||null, b.summary_two_lines_plain||null,
                b.preferred_timing||null,
                b.message_consent===undefined||b.message_consent===null?null:(b.message_consent?1:0),
                t, lead.id, T);
              if (b.customer_name || b.email)
                db.prepare(`UPDATE customers SET name=COALESCE(?,name),
                  email=COALESCE(?,email) WHERE tenant_id=? AND phone=?`)
                  .run(b.customer_name||null, b.email||null, T, b.caller_phone);
              db.exec('COMMIT');
              return send(res, 200, { duplicate: true, merged: true,
                call_id: existing.id, lead: leadRow(db, lead.id, T) });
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
            db.prepare(`INSERT INTO calls (id,tenant_id,provider_call_id,caller_phone,source,outcome,language,started_at,ended_at,created_at,duration_sec,est_cost_cents,cost_flags)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(callId, T, b.provider_call_id, b.caller_phone,
              b.source || 'voice_ai_after_hours', b.call_outcome || null,
              b.language || 'en-CA', b.call_started_at_utc || null, b.call_ended_at_utc || null, t,
              fin.duration_sec || null, fin.est_cost_cents, JSON.stringify(fin.flags));
            if (_testFailAfterCallInsert) throw new Error('simulated_crash_after_call_insert');
          }
          const leadId = id();
          db.prepare(`INSERT INTO leads (id,tenant_id,call_id,customer_id,vehicle_id,status,intent,service_needed,
            glass_position,damage_type,city,nearest_intersection,mobile_service,paying,urgency_class,
            summary_two_lines,missing_fields,preferred_timing,message_consent,price_promised_by_ai,is_demo,created_at,updated_at,knowledge_gap,callback_at,follow_up_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(leadId, T, callId, cust.id, vehicleId,
            'NEW', intel.intent, b.service_needed || null, b.glass_position || null,
            b.damage_type || null, b.city || null, b.nearest_intersection || null,
            b.mobile_service === undefined || b.mobile_service === null ? null : (b.mobile_service ? 1 : 0),
            b.paying || null, b.urgency_class || 'normal', b.summary_two_lines_plain || null,
            JSON.stringify(b.missing_fields || []), b.preferred_timing || null,
            b.message_consent === undefined || b.message_consent === null ? null : (b.message_consent ? 1 : 0),
            0, b.is_demo ? 1 : 0, t, t, intel.knowledge_gap ? 1 : 0, b.callback_at || null, b.callback_at || null);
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
          call_id: result.callId, lead: leadRow(db, result.leadId, T),
          financial: fin, intelligence: intel });
      }


      // GET /me — branding (client name) + my role/custom permissions
      if (path === '/me' && req.method === 'GET') {
        return send(res, 200, { business: wa.BUSINESS, role: auth.role,
          user_id: auth.user_id, tenant_id: auth.tenant_id,
          permissions: permissionsFor(auth).map((k) => ({ key: k, label: LABELS[k] })) });
      }

      // GET /calls — simple call list (owner/manager/technician with calls.view)
      if (path === '/calls' && req.method === 'GET') {
        if (!can(auth, 'calls.view')) return send(res, 403, { error: 'no permission: calls.view' });
        const rows = db.prepare(`SELECT calls.id, calls.caller_phone, calls.source,
            calls.outcome, calls.language, calls.created_at, leads.id AS lead_id,
            leads.status AS lead_status, customers.name AS customer_name
          FROM calls LEFT JOIN leads ON leads.call_id = calls.id AND leads.tenant_id = calls.tenant_id
          LEFT JOIN customers ON customers.id = leads.customer_id AND customers.tenant_id = calls.tenant_id
          WHERE calls.tenant_id=? ORDER BY calls.created_at DESC LIMIT 200`).all(auth.tenant_id);
        return send(res, 200, { calls: rows });
      }

      // GET /reports/summary — business-level numbers, plain counts only
      if (path === '/reports/summary' && req.method === 'GET') {
        if (!can(auth, 'reports.view')) return send(res, 403, { error: 'no permission: reports.view' });
        const T = auth.tenant_id;
        const one = (sql, ...a) => db.prepare(sql).get(T, ...a).n;
        const grp = (sql) => Object.fromEntries(
          db.prepare(sql).all(T).map((r) => [r.k || 'not_told', r.n]));
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
        return send(res, 200, {
          business: wa.BUSINESS.name,
          calls_total: one('SELECT COUNT(*) n FROM calls WHERE tenant_id=? AND id NOT IN (SELECT call_id FROM leads WHERE tenant_id=calls.tenant_id AND is_demo=1)'),
          calls_today: one('SELECT COUNT(*) n FROM calls WHERE tenant_id=? AND id NOT IN (SELECT call_id FROM leads WHERE tenant_id=calls.tenant_id AND is_demo=1) AND created_at>=?', today.toISOString()),
          leads_total: one('SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0'),
          leads_last_7_days: one('SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 AND created_at>=?', weekAgo),
          leads_by_status: grp('SELECT status k, COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 GROUP BY status'),
          leads_by_urgency: grp('SELECT urgency_class k, COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 GROUP BY urgency_class'),
          leads_by_service: grp('SELECT service_needed k, COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 GROUP BY service_needed'),
          quotes_recorded: one('SELECT COUNT(*) n FROM quotes WHERE tenant_id=? AND lead_id IN (SELECT id FROM leads WHERE tenant_id=quotes.tenant_id AND is_demo=0)'),
          quotes_sent_confirmed: one("SELECT COUNT(*) n FROM quotes WHERE tenant_id=? AND lead_id IN (SELECT id FROM leads WHERE tenant_id=quotes.tenant_id AND is_demo=0) AND delivery_status='SENT'"),
          jobs_booked: one("SELECT COUNT(*) n FROM jobs WHERE tenant_id=? AND lead_id IN (SELECT id FROM leads WHERE tenant_id=jobs.tenant_id AND is_demo=0) AND status<>'CANCELLED'"),
          leads_approved: one("SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 AND status='APPROVED'"),
          follow_up_due: one("SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 AND follow_up_at IS NOT NULL AND follow_up_at<=? AND status NOT IN ('CLOSED','CANCELLED','DECLINED')", now()),
          unassigned_new: one("SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 AND status='NEW' AND (assigned_to IS NULL OR assigned_to='')"),
          price_promised_by_ai: one('SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 AND price_promised_by_ai=1 AND is_demo=0'),
        });
      }

      // GET /leads/:id/whatsapp?price_cad= — one-click forward links (wa.me)
      const mWa = path.match(/^\/leads\/([^/]+)\/whatsapp$/);
      if (mWa && req.method === 'GET') {
        if (!can(auth, 'quotes.send')) return send(res, 403, { error: 'no permission: quotes.send' });
        const lead = leadRow(db, mWa[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        const price = Number(url.searchParams.get('price_cad')) || null;
        const summary = wa.teamSummaryText(lead);
        const quote = wa.quoteTemplateText(lead, price);
        return send(res, 200, {
          team_summary_text: summary,
          team_forward_url: wa.waLink('', summary),
          customer_quote_text: quote,
          customer_whatsapp_url: lead.message_consent === false ? null : wa.waLink(lead.customer_phone, quote),
          message_consent: lead.message_consent,
          note: lead.message_consent === false
            ? 'Customer said no to WhatsApp messages. Call them instead (CASL). Team forward still works.'
            : 'Link opens WhatsApp with message ready. Technician taps Send. Not auto-sent.',
        });
      }

      // GET /leads?status=NEW
      if (path === '/leads' && req.method === 'GET') {
        if (!can(auth, 'leads.view')) {
          return send(res, 403, { error: 'no permission: leads.view' });
        }
        const status = url.searchParams.get('status');
        const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 100));
        const offset = Math.min(100000, Math.max(0, parseInt(url.searchParams.get('offset'), 10) || 0));
        const total = status
          ? db.prepare('SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND status=?').get(auth.tenant_id, status).n
          : db.prepare('SELECT COUNT(*) n FROM leads WHERE tenant_id=?').get(auth.tenant_id).n;
        const rows = status
          ? db.prepare('SELECT id FROM leads WHERE tenant_id=? AND status=? ORDER BY created_at DESC LIMIT ? OFFSET ?').all(auth.tenant_id, status, limit, offset)
          : db.prepare('SELECT id FROM leads WHERE tenant_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?').all(auth.tenant_id, limit, offset);
        return send(res, 200, { leads: rows.map((r) => leadRow(db, r.id, auth.tenant_id)), total, limit, offset });
      }

      const mStatus = path.match(/^\/leads\/([^/]+)\/status$/);
      if (mStatus && req.method === 'PATCH') {
        if (!can(auth, 'leads.status')) {
          return send(res, 403, { error: 'no permission: leads.status' });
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
        // F-13: cancelling a lead cancels its open jobs (no phantom booked).
        if (b.status === 'CANCELLED') {
          db.prepare("UPDATE jobs SET status='CANCELLED', updated_at=? WHERE tenant_id=? AND lead_id=? AND status<>'CANCELLED'")
            .run(now(), auth.tenant_id, lead.id);
        }
        audit(db, auth.tenant_id, auth.user_id, 'lead_status', 'lead', lead.id,
          { from: lead.status, to: b.status });
        return send(res, 200, { lead: leadRow(db, lead.id, auth.tenant_id) });
      }

      const mQuote = path.match(/^\/leads\/([^/]+)\/quote$/);
      if (mQuote && req.method === 'POST') {
        // Price is technician-only: the AI role can never quote (audit fix).
        if (!can(auth, 'quotes.send')) {
          return send(res, 403, { error: 'no permission: quotes.send' });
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
        if (!Number.isFinite(price) || price < 0.01 || price > 100000) {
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
          if (b.sent_via === 'whatsapp') delivery = 'whatsapp_link_ready';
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
          delivery: result,
          customer_whatsapp_url: b.sent_via === 'whatsapp' && lead.message_consent !== false
            ? wa.waLink(lead.customer_phone, wa.quoteTemplateText(lead, price)) : null,
          message_consent: lead.message_consent,
          lead: leadRow(db, lead.id, auth.tenant_id) });
      }

      // PATCH /leads/:id/details — technician fixes wrong details.
      // AI role has no leads.edit. Every change audit-logged (fields only).
      const mEdit = path.match(/^\/leads\/([^/]+)\/details$/);
      if (mEdit && req.method === 'PATCH') {
        if (!can(auth, 'leads.edit')) return send(res, 403, { error: 'no permission: leads.edit' });
        const b = await readBody(req);
        const lead = leadRow(db, mEdit[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        const bad = (f) => send(res, 400, { error: `invalid ${f}` });
        if (!optStr(b.customer_name, 120) || !optStr(b.customer_phone, 32) ||
            !optStr(b.customer_email, 254) || !optStr(b.city, 120) ||
            !optStr(b.service_needed, 80) || !optStr(b.glass_position, 80) ||
            !optStr(b.damage_type, 120) || !optStr(b.nearest_intersection, 200) ||
            !optStr(b.vehicle_make, 60) || !optStr(b.vehicle_model, 60) ||
            !optStr(b.summary_two_lines, 500) || !optStr(b.preferred_timing, 120) ||
            !optStr(b.assigned_to, 120) || !optStr(b.follow_up_at, 40)) return bad('text field');
        if (b.paying !== undefined && b.paying !== null && !PAYING.includes(b.paying)) return bad('paying');
        if (b.vin && !(typeof b.vin === 'string' && /^[A-HJ-NPR-Z0-9]{17}$/i.test(b.vin))) return bad('vin');
        if (b.vehicle_year !== undefined && b.vehicle_year !== null &&
            !(Number.isInteger(b.vehicle_year) && b.vehicle_year >= 1980 && b.vehicle_year <= 2100)) return bad('vehicle_year');
        if (b.mobile_service !== undefined && b.mobile_service !== null &&
            typeof b.mobile_service !== 'boolean') return bad('mobile_service');
        if (b.message_consent !== undefined && b.message_consent !== null &&
            typeof b.message_consent !== 'boolean') return bad('message_consent');
        if (b.follow_up_at && Number.isNaN(Date.parse(b.follow_up_at))) return bad('follow_up_at');
        const changed = [];
        db.exec('BEGIN IMMEDIATE');
        try {
          const custUpd = [['customer_name', 'name'], ['customer_phone', 'phone'],
            ['customer_email', 'email'], ['city', 'city']].filter(([k]) => b[k] !== undefined);
          if (custUpd.length && lead.customer_id) {
            // Phone is identity: refuse stealing another customer's phone.
            if (b.customer_phone) {
              const other = db.prepare('SELECT id FROM customers WHERE tenant_id=? AND phone=? AND id<>?')
                .get(auth.tenant_id, b.customer_phone, lead.customer_id);
              if (other) { db.exec('ROLLBACK'); return send(res, 409, { error: 'phone already belongs to another customer' }); }
            }
            db.prepare(`UPDATE customers SET ${custUpd.map(([, c]) => c + '=?').join(',')} WHERE id=? AND tenant_id=?`)
              .run(...custUpd.map(([k]) => b[k] || null), lead.customer_id, auth.tenant_id);
            changed.push(...custUpd.map(([k]) => k));
          }
          const leadUpd = ['service_needed', 'glass_position', 'damage_type', 'city',
            'nearest_intersection', 'paying', 'summary_two_lines', 'preferred_timing',
            'assigned_to', 'follow_up_at'].filter((k) => b[k] !== undefined);
          if (b.mobile_service !== undefined) leadUpd.push('mobile_service');
          if (b.message_consent !== undefined) leadUpd.push('message_consent');
          if (leadUpd.length) {
            db.prepare(`UPDATE leads SET ${leadUpd.map((c) => c + '=?').join(',')}, updated_at=? WHERE id=? AND tenant_id=?`)
              .run(...leadUpd.map((k) => (k === 'mobile_service' || k === 'message_consent')
                ? (b[k] === null ? null : (b[k] ? 1 : 0)) : (b[k] || null)),
                now(), lead.id, auth.tenant_id);
            changed.push(...leadUpd);
          }
          const vehUpd = [['vehicle_year', 'year'], ['vehicle_make', 'make'],
            ['vehicle_model', 'model'], ['vin', 'vin']].filter(([k]) => b[k] !== undefined);
          if (vehUpd.length) {
            let vid = lead.vehicle_id;
            if (!vid) { vid = id();
              db.prepare('INSERT INTO vehicles (id,tenant_id,customer_id,vin_status,created_at) VALUES (?,?,?,?,?)')
                .run(vid, auth.tenant_id, lead.customer_id, 'not_given', now());
              db.prepare('UPDATE leads SET vehicle_id=? WHERE id=? AND tenant_id=?')
                .run(vid, lead.id, auth.tenant_id); }
            // Edited VIN is unverified until customer confirms — never 'ok'.
            const extra = b.vin !== undefined ? ", vin_status='unverified'" : '';
            db.prepare(`UPDATE vehicles SET ${vehUpd.map(([, c]) => c + '=?').join(',')}${extra} WHERE id=? AND tenant_id=?`)
              .run(...vehUpd.map(([k]) => b[k] || null), vid, auth.tenant_id);
            changed.push(...vehUpd.map(([k]) => k));
          }
          audit(db, auth.tenant_id, auth.user_id, 'lead_details_edited', 'lead', lead.id, { fields: changed });
          db.exec('COMMIT');
        } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
        return send(res, 200, { lead: leadRow(db, lead.id, auth.tenant_id), changed });
      }

      // POST /leads/:id/quote/confirm-sent — technician tapped Send in
      // WhatsApp and confirms here. Only then QUOTE_SENT (never assumed).
      const mConfirm = path.match(/^\/leads\/([^/]+)\/quote\/confirm-sent$/);
      if (mConfirm && req.method === 'POST') {
        if (!can(auth, 'quotes.send')) return send(res, 403, { error: 'no permission: quotes.send' });
        const lead = leadRow(db, mConfirm[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        if (lead.status !== 'QUOTE_PENDING') {
          return send(res, 409, { error: `cannot confirm sent from status ${lead.status}` });
        }
        const quote = db.prepare(`SELECT * FROM quotes WHERE tenant_id=? AND lead_id=?
          ORDER BY created_at DESC LIMIT 1`).get(auth.tenant_id, lead.id);
        if (!quote) return send(res, 409, { error: 'no quotation recorded yet' });
        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare("UPDATE quotes SET delivery_status='SENT', sent_at=? WHERE id=? AND tenant_id=?")
            .run(now(), quote.id, auth.tenant_id);
          const upd = db.prepare("UPDATE leads SET status='QUOTE_SENT', updated_at=? WHERE id=? AND tenant_id=? AND status='QUOTE_PENDING'")
            .run(now(), lead.id, auth.tenant_id);
          if (!upd.changes) { db.exec('ROLLBACK'); return send(res, 409, { error: 'status changed concurrently, reload' }); }
          audit(db, auth.tenant_id, auth.user_id, 'quote_sent_confirmed', 'quote', quote.id, { lead_id: lead.id });
          db.exec('COMMIT');
        } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
        return send(res, 200, { quote_id: quote.id, delivery: 'sent_confirmed_by_technician',
          lead: leadRow(db, lead.id, auth.tenant_id) });
      }

      // POST /leads/:id/book — human-confirmed booking only (AI never books).
      const mBook = path.match(/^\/leads\/([^/]+)\/book$/);
      if (mBook && req.method === 'POST') {
        if (!can(auth, 'leads.status')) return send(res, 403, { error: 'no permission: leads.status' });
        const b = await readBody(req);
        const lead = leadRow(db, mBook[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        if (lead.status !== 'APPROVED') return send(res, 409, { error: `cannot book from status ${lead.status}; customer must approve quotation first` });
        if (!b.scheduled_for || Number.isNaN(Date.parse(b.scheduled_for))) return send(res, 400, { error: 'scheduled_for (date/time) required' });
        if (Date.parse(b.scheduled_for) < Date.now() - 5 * 60e3) return send(res, 400, { error: 'scheduled_for cannot be in the past' });
        if (!optStr(b.technician, 120)) return send(res, 400, { error: 'invalid technician' });
        const existingJob = db.prepare("SELECT id FROM jobs WHERE tenant_id=? AND lead_id=? AND status<>'CANCELLED'").get(auth.tenant_id, lead.id);
        if (existingJob) return send(res, 409, { error: 'job already booked for this lead', job_id: existingJob.id });
        const quote = db.prepare('SELECT id FROM quotes WHERE tenant_id=? AND lead_id=? ORDER BY created_at DESC LIMIT 1').get(auth.tenant_id, lead.id);
        const jobId = id();
        db.prepare(`INSERT INTO jobs (id,tenant_id,lead_id,quote_id,status,scheduled_for,technician,created_at,updated_at)
          VALUES (?,?,?,?, 'SCHEDULED', ?,?,?,?)`).run(jobId, auth.tenant_id, lead.id, quote ? quote.id : null,
          b.scheduled_for, b.technician || null, now(), now());
        audit(db, auth.tenant_id, auth.user_id, 'job_booked', 'job', jobId, { lead_id: lead.id });
        return send(res, 201, { job_id: jobId, status: 'SCHEDULED', scheduled_for: b.scheduled_for, technician: b.technician || null, lead: leadRow(db, lead.id, auth.tenant_id) });
      }
      if (path === '/jobs' && req.method === 'GET') {
        if (!can(auth, 'leads.view')) return send(res, 403, { error: 'no permission: leads.view' });
        const rows = db.prepare(`SELECT jobs.*, customers.name AS customer_name, customers.phone AS customer_phone
          FROM jobs LEFT JOIN leads ON leads.id=jobs.lead_id AND leads.tenant_id=jobs.tenant_id
          LEFT JOIN customers ON customers.id=leads.customer_id AND customers.tenant_id=jobs.tenant_id
          WHERE jobs.tenant_id=? ORDER BY jobs.scheduled_for ASC LIMIT 200`).all(auth.tenant_id);
        return send(res, 200, { jobs: rows });
      }
      // DELETE /customers/:id — PIPEDA erasure, owner/settings only.
      const mDel = path.match(/^\/customers\/([^/]+)$/);
      if (mDel && req.method === 'DELETE') {
        if (!can(auth, 'settings.manage')) return send(res, 403, { error: 'no permission: settings.manage' });
        const cust = db.prepare('SELECT id, phone FROM customers WHERE id=? AND tenant_id=?').get(mDel[1], auth.tenant_id);
        if (!cust) return send(res, 404, { error: 'customer not found' });
        db.exec('BEGIN IMMEDIATE');
        try {
          const leadIds = db.prepare('SELECT id FROM leads WHERE tenant_id=? AND customer_id=?').all(auth.tenant_id, cust.id).map(r=>r.id);
          for (const lid of leadIds) {
            db.prepare('DELETE FROM outbox WHERE tenant_id=? AND lead_id=?').run(auth.tenant_id, lid);
            db.prepare('DELETE FROM notifications WHERE tenant_id=? AND lead_id=?').run(auth.tenant_id, lid);
            db.prepare('DELETE FROM quotes WHERE tenant_id=? AND lead_id=?').run(auth.tenant_id, lid);
            db.prepare('DELETE FROM jobs WHERE tenant_id=? AND lead_id=?').run(auth.tenant_id, lid);
          }
          // F-11: erase call PII too (linked calls + same caller phone).
          const callIds = db.prepare('SELECT call_id FROM leads WHERE tenant_id=? AND customer_id=? AND call_id IS NOT NULL').all(auth.tenant_id, cust.id).map(r=>r.call_id);
          for (const cid of callIds) db.prepare('DELETE FROM calls WHERE tenant_id=? AND id=?').run(auth.tenant_id, cid);
          if (cust.phone) db.prepare('DELETE FROM calls WHERE tenant_id=? AND caller_phone=?').run(auth.tenant_id, cust.phone);
          db.prepare('DELETE FROM leads WHERE tenant_id=? AND customer_id=?').run(auth.tenant_id, cust.id);
          db.prepare('DELETE FROM vehicles WHERE tenant_id=? AND customer_id=?').run(auth.tenant_id, cust.id);
          db.prepare('DELETE FROM customer_activity WHERE tenant_id=? AND customer_id=?').run(auth.tenant_id, cust.id);
          db.prepare('DELETE FROM customers WHERE tenant_id=? AND id=?').run(auth.tenant_id, cust.id);
          audit(db, auth.tenant_id, auth.user_id, 'customer_erased', 'customer', cust.id, { leads_erased: leadIds.length });
          db.exec('COMMIT');
        } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
        return send(res, 200, { erased: true });
      }

      // Dept A: cost tracking (estimates until invoice reconciliation)
      if (path === '/reports/costs' && req.method === 'GET') {
        if (!can(auth, 'reports.view')) return send(res, 403, { error: 'no permission: reports.view' });
        const T = auth.tenant_id; const cfg = feat.financialConfig();
        const agg = db.prepare(`SELECT COUNT(*) calls, COALESCE(SUM(duration_sec),0) duration_sec,
          COALESCE(SUM(est_cost_cents),0) est_cost_cents FROM calls WHERE tenant_id=?`).get(T);
        const leads = db.prepare('SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0').get(T).n;
        const jobs = db.prepare("SELECT COUNT(*) n FROM jobs WHERE tenant_id=? AND status<>'CANCELLED'").get(T).n;
        const today = new Date(); today.setHours(0,0,0,0);
        const todayCost = db.prepare('SELECT COALESCE(SUM(est_cost_cents),0) n FROM calls WHERE tenant_id=? AND created_at>=?').get(T, today.toISOString()).n;
        const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
        const monthCost = db.prepare('SELECT COALESCE(SUM(est_cost_cents),0) n FROM calls WHERE tenant_id=? AND created_at>=?').get(T, monthStart.toISOString()).n;
        const budget = feat.budgetStatus(monthCost, cfg);
        return send(res, 200, { ...agg, cost_is_estimate: true, currency: 'CAD',
          cost_per_lead_cents: leads ? Math.round(agg.est_cost_cents / leads) : null,
          cost_per_job_cents: jobs ? Math.round(agg.est_cost_cents / jobs) : null,
          today_est_cost_cents: todayCost, daily_budget_cents: cfg.dailyBudgetCents,
          month_est_cost_cents: monthCost, monthly_budget_cents: cfg.monthlyBudgetCents,
          monthly_alert: budget.monthly_alert, monthly_exceeded: budget.monthly_exceeded,
          per_call_cost_cap_cents: cfg.perCallCostCapCents, budget_action: budget.action,
          budget_alert: todayCost >= cfg.dailyBudgetCents,
          note: 'Estimate only. Reconcile with provider invoices. Budget hit = alert + human fallback, never silent AI off.' });
      }
      // Dept B: recovery queue + conversion
      if (path === '/recovery/queue' && req.method === 'GET') {
        if (!can(auth, 'leads.view')) return send(res, 403, { error: 'no permission: leads.view' });
        const rows = db.prepare('SELECT id FROM leads WHERE tenant_id=? AND is_demo=0 ORDER BY created_at ASC LIMIT 200').all(auth.tenant_id);
        const queue = rows.map((r) => leadRow(db, r.id, auth.tenant_id))
          .map((lead) => ({ lead, reasons: feat.recoveryReasons(lead) }))
          .filter((x) => x.reasons.length);
        return send(res, 200, { queue, count: queue.length });
      }
      if (path === '/reports/conversion' && req.method === 'GET') {
        if (!can(auth, 'reports.view')) return send(res, 403, { error: 'no permission: reports.view' });
        const T = auth.tenant_id;
        const n = (sql) => db.prepare(sql).get(T).n;
        return send(res, 200, feat.conversionFunnel({
          leads: n('SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0'),
          quoted: n('SELECT COUNT(DISTINCT lead_id) n FROM quotes WHERE tenant_id=?'),
          approved: n("SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND is_demo=0 AND status IN ('APPROVED','CLOSED')"),
          jobs: n("SELECT COUNT(*) n FROM jobs WHERE tenant_id=? AND status<>'CANCELLED'") }));
      }
      const mCb = path.match(/^\/leads\/([^/]+)\/callback$/);
      if (mCb && req.method === 'POST') {
        if (!can(auth, 'leads.edit')) return send(res, 403, { error: 'no permission: leads.edit' });
        const b = await readBody(req);
        const lead = leadRow(db, mCb[1], auth.tenant_id);
        if (!lead) return send(res, 404, { error: 'lead not found' });
        if (!b.callback_at || Number.isNaN(Date.parse(b.callback_at))) return send(res, 400, { error: 'callback_at required (date/time)' });
        db.prepare('UPDATE leads SET callback_at=?, follow_up_at=?, updated_at=? WHERE id=? AND tenant_id=?')
          .run(b.callback_at, b.callback_at, now(), lead.id, auth.tenant_id);
        audit(db, auth.tenant_id, auth.user_id, 'callback_scheduled', 'lead', lead.id, { callback_at: b.callback_at });
        return send(res, 200, { lead: leadRow(db, lead.id, auth.tenant_id) });
      }
      // Alerts visibility: owner can prove pending/sent/failed without PII.
      if (path === '/alerts/status' && req.method === 'GET') {
        if (!can(auth, 'reports.view')) return send(res, 403, { error: 'no permission: reports.view' });
        const rows = db.prepare('SELECT status, COUNT(*) n, MIN(created_at) oldest FROM outbox WHERE tenant_id=? GROUP BY status').all(auth.tenant_id);
        const counts = { PENDING: 0, SENT: 0, FAILED: 0 };
        let oldestPending = null;
        for (const r of rows) { counts[r.status] = r.n; if (r.status === 'PENDING') oldestPending = r.oldest; }
        return send(res, 200, { counts, oldest_pending_at: oldestPending,
          email_configured: !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.ALERT_EMAIL_TO),
          whatsapp_auto_send: false,
          note: 'WhatsApp is one-click ready-to-send until client WABA/payment; email sends only when configured. Pending is never reported as delivered.' });
      }
      if (path === '/outbox/process' && req.method === 'POST') {
        if (!can(auth, 'outbox.process')) return send(res, 403, { error: 'no permission: outbox.process' });
        return send(res, 200, await processOutbox(db));
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      if (e.message === 'bad_json') return send(res, 400, { error: 'invalid JSON' });
      if (e.message === 'too_large') return send(res, 413, { error: 'body too large' });
      if (e.message === 'body_timeout') return send(res, 408, { error: 'request timeout' });
      return send(res, 500, { error: 'internal' });
    }
  });
  server.db = db;
  return server;
}

if (require.main === module) {
  if (!process.env.API_TOKEN && !process.env.API_TOKENS_JSON) {
    log('error', 'startup_refused_no_auth', {});
    process.exit(1);
  }
  const port = Number(process.env.PORT || 8787);
  const srv = createServer({ dbPath: process.env.DB_PATH || 'famous-auto-glass.db' });
  startOutboxScheduler(srv.db, Number(process.env.OUTBOX_INTERVAL_MS || 60000));
  srv.listen(port, () => log('info', 'api_listening', { port }));
}

module.exports = { createServer, LEAD_TRANSITIONS, openDb };
