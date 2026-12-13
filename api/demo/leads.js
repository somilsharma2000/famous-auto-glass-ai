/* Serverless demo lead endpoint (POST/GET /api/demo/leads).
 * Demo only: made-up details, labelled, auto-expire 24h, no VIN/email.
 * Durable free storage needs an external store env (Vercel functions have
 * read-only/ephemeral disk): UPSTASH_REDIS_REST_URL/TOKEN or
 * KV_REST_API_URL/TOKEN (Upstash free tier / Vercel Marketplace KV).
 * Without env we say so honestly (storage:"browser-only") — the demo page
 * then keeps the lead in the same browser only. Never fake a save. */
const crypto = require("node:crypto");

const KEY = "fag:demo:leads";
const TTL_MS = 24 * 3600e3;
const MAX_LEADS = 50;
const hits = new Map();

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
function storeEnv() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}
async function redis(env, cmd) {
  const r = await fetch(env.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.token, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error("store " + r.status);
  return (await r.json()).result;
}
function clean(v, max) {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "";
}
/* Validate + strip: only demo essentials. VIN/email deliberately dropped. */
function validateLead(body, nowMs) {
  if (!body || typeof body !== "object") return null;
  const lead = {
    id: "demo-" + crypto.randomBytes(6).toString("hex"),
    demo: true,
    name: clean(body.name, 60),
    phone: clean(body.phone, 25),
    car: clean(body.car, 80),
    glass: clean(body.glass, 100),
    city: clean(body.city, 60),
    paying: ["insurance", "customer", "not_told"].includes(body.paying) ? body.paying : "not_told",
    summary: clean(body.summary, 300),
    created_at: new Date(nowMs).toISOString(),
    expires_at: new Date(nowMs + TTL_MS).toISOString(),
  };
  if (!lead.name || !lead.glass) return null;
  if (lead.phone && lead.phone.replace(/\D/g, "").length < 7) return null;
  return lead;
}
function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 8192) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(data || "{}")); } catch { resolve(null); } });
    req.on("error", () => resolve(null));
  });
}

async function handler(req, res) {
  const env = storeEnv();
  if (req.method === "GET") {
    if (!env) return send(res, 200, { leads: [], storage: "browser-only",
      note: "No shared demo store switched on; demo requests show only in the browser that saved them." });
    try {
      const rows = (await redis(env, ["LRANGE", KEY, 0, MAX_LEADS - 1])) || [];
      const now = Date.now();
      let leads = rows.map((r) => { try { return JSON.parse(r); } catch { return null; } })
        .filter((l) => l && Date.parse(l.expires_at) > now);
      const readToken = process.env.DEMO_LEADS_READ_TOKEN || "";
      const authed = readToken && (req.headers||{}).authorization === "Bearer " + readToken;
      if (!authed) leads = leads.map((l) => ({ ...l, summary: "",
        phone: l.phone ? "***-***-" + String(l.phone).replace(/\D/g,"").slice(-4) : "" }));
      return send(res, 200, { leads, storage: "shared-demo-store", masked: !authed });
    } catch { return send(res, 502, { error: "Request service unavailable" }); }
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "method not allowed" });
  }
  const ip = String((req.headers && req.headers["x-forwarded-for"]) || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  if (recent.length >= 10) return send(res, 429, { error: "Please try again in a little while" });
  recent.push(now); hits.set(ip, recent);

  const lead = validateLead(await readBody(req), now);
  if (!lead) return send(res, 422, { error: "Name, glass and a valid phone number are needed" });
  if (!env) return send(res, 200, { saved: false, storage: "browser-only", lead,
    note: "Shared demo store not switched on. Saved in this browser only." });
  try {
    await redis(env, ["LPUSH", KEY, JSON.stringify(lead)]);
    await redis(env, ["LTRIM", KEY, 0, MAX_LEADS - 1]);
    await redis(env, ["EXPIRE", KEY, Math.floor(TTL_MS / 1000)]);
    return send(res, 201, { saved: true, storage: "shared-demo-store", lead });
  } catch { return send(res, 502, { saved: false, error: "Request service unavailable" }); }
}
module.exports = handler;
module.exports.validateLead = validateLead;
module.exports.TTL_MS = TTL_MS;
