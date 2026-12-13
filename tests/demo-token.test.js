/* Serverless demo token endpoint tests. Run: node --test tests/demo-token.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const handler = require("../api/demo/token.js");

function call(method, ip) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 0,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      end(body) { resolve({ status: this.statusCode, headers: this.headers,
        json: JSON.parse(body) }); },
    };
    handler({ method, headers: { "x-forwarded-for": ip || "1.2.3.4" },
      socket: {} }, res);
  });
}

function clearEnv() {
  for (const k of ["DEMO_VOICE_URL", "DEMO_VOICE_KEY", "DEMO_VOICE_SECRET",
    "DEMO_VOICE_AGENT_NAME", "DEMO_AGENT_NAME"]) delete process.env[k];
}

test("unset env = 503 honest, GET = 405", async () => {
  clearEnv();
  assert.equal((await call("POST")).status, 503);
  assert.equal((await call("GET")).status, 405);
});

test("configured = generic {url,token}, valid HS256, agent dispatch", async () => {
  clearEnv();
  process.env.DEMO_VOICE_URL = "wss://voice.example.com";
  process.env.DEMO_VOICE_KEY = "test-key";
  process.env.DEMO_VOICE_SECRET = "test-secret";
  process.env.DEMO_VOICE_AGENT_NAME = "receptionist";
  const r = await call("POST", "5.6.7.8");
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).sort(), ["token", "url"]);
  assert.equal(r.json.url, "wss://voice.example.com");
  const [h, p, sig] = r.json.token.split(".");
  const expect = crypto.createHmac("sha256", "test-secret")
    .update(h + "." + p).digest("base64url");
  assert.equal(sig, expect);
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  assert.equal(payload.iss, "test-key");
  assert.equal(payload.video.roomJoin, true);
  assert.equal(payload.roomConfig.agents[0].agentName, "receptionist");
  assert.ok(payload.exp - payload.nbf <= 900);
  clearEnv();
});

test("rate limit: 21st request in window = 429", async () => {
  clearEnv();
  process.env.DEMO_VOICE_URL = "wss://voice.example.com";
  process.env.DEMO_VOICE_KEY = "k";
  process.env.DEMO_VOICE_SECRET = "s";
  let last;
  for (let i = 0; i < 21; i++) last = await call("POST", "9.9.9.9");
  assert.equal(last.status, 429);
  clearEnv();
});

test("no provider name in client-visible or endpoint code", () => {
  for (const f of ["api/demo/token.js", "apps/web/demo-config.js",
    "apps/web/demo-config.example.js"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.doesNotMatch(src, /livekit|openai|twilio|telnyx|elevenlabs/i, f);
  }
  const cfg = fs.readFileSync(
    path.join(__dirname, "..", "apps/web/demo-config.js"), "utf8");
  assert.match(cfg, /tokenEndpoint:\s*"\/api\/demo\/token"/);
});
