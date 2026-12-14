/* Serverless demo voice session endpoint (POST /api/demo/token).
 * Public client demo, no login. Credentials stay server-side in env:
 * DEMO_VOICE_URL, DEMO_VOICE_KEY, DEMO_VOICE_SECRET, DEMO_VOICE_AGENT_NAME
 * (DEMO_AGENT_NAME also accepted). Response is generic { url, token }.
 * Not configured = 503 honest; demo page then shows its sample fallback.
 * Basic per-IP rate limit (in-memory, per instance). */
const crypto = require("node:crypto");

const hits = new Map(); // ip -> [timestamps]
let globalDay = ''; let globalCount = 0; // spend brake across all IPs
const LIMIT = 20;
const WINDOW_MS = 3600e3;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function clientIp(req) {
  const fwd = req.headers && req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd) return fwd.split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

async function sharedCapHit(cap, period) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const tok = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (!url || !tok) return false;
  const day = period || new Date().toISOString().slice(0,10);
  const r = await fetch(url.replace(/\/$/,""), { method:"POST",
    headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},
    body: JSON.stringify(["INCR","fag:demo:token:"+day]) });
  if (!r.ok) return true; // fail closed on store error
  const n = (await r.json()).result;
  if (n === 1) await fetch(url.replace(/\/$/,""), { method:"POST",
    headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},
    body: JSON.stringify(["EXPIRE","fag:demo:token:"+day,90000]) }).catch(()=>{});
  return n > cap;
}
module.exports = async function handler(req, res) {
  if (process.env.DEMO_VOICE_DISABLED === "1")
    return send(res, 503, { error: "live voice is off right now" });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "method not allowed" });
  }
  const url = process.env.DEMO_VOICE_URL || "";
  const key = process.env.DEMO_VOICE_KEY || "";
  const secret = process.env.DEMO_VOICE_SECRET || "";
  const agentName =
    process.env.DEMO_VOICE_AGENT_NAME || process.env.DEMO_AGENT_NAME || "";
  if (!url || !key || !secret) {
    return send(res, 503, { error: "live voice not switched on yet" });
  }
  const ip = clientIp(req);
  const nowMs = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => nowMs - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    return send(res, 429, { error: "Please try again in a little while" });
  }
  // Global daily budget cap: rotating IPs cannot drain demo minutes.
  // Honest limit: per serverless instance; provider-side cap still needed.
  const day = new Date(nowMs).toISOString().slice(0, 10);
  if (day !== globalDay) { globalDay = day; globalCount = 0; }
  const dailyCap = Math.max(1, parseInt(process.env.DEMO_DAILY_CAP || '200', 10) || 200);
  if (globalCount >= dailyCap) {
    return send(res, 429, { error: "Please try again tomorrow" });
  }
  if (await sharedCapHit(dailyCap).catch(() => true))
    return send(res, 429, { error: "Please try again tomorrow" });
  // Monthly cap: demo minutes cannot drain the month budget.
  const monthlyCap = Math.max(1, parseInt(process.env.DEMO_MONTHLY_CAP || '3000', 10) || 3000);
  if (await sharedCapHit(monthlyCap, 'month-' + day.slice(0,7)).catch(() => true))
    return send(res, 429, { error: "Please try again later" });
  globalCount++;
  recent.push(nowMs);
  hits.set(ip, recent);

  const room = "demo-" + crypto.randomBytes(6).toString("hex");
  const identity = "visitor-" + crypto.randomBytes(6).toString("hex");
  const nowS = Math.floor(nowMs / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const payload = {
    iss: key,
    sub: identity,
    nbf: nowS,
    exp: nowS + 600, // per-call cap: 10 min max session
    name: "Demo visitor",
    video: {
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canPublishSources: ['microphone'],
    },
    ...(agentName
      ? { roomConfig: { agents: [{ agentName }] } }
      : {}),
  };
  const unsigned = b64({ alg: "HS256", typ: "JWT" }) + "." + b64(payload);
  const sig = crypto
    .createHmac("sha256", secret)
    .update(unsigned)
    .digest("base64url");
  return send(res, 200, { url, token: unsigned + "." + sig });
};
