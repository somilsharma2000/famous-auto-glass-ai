const test = require("node:test");
const assert = require("node:assert");
const handler = require("../api/demo/leads.js");
const demo = require("../apps/web/demo.js");

function mockRes() {
  return { statusCode: 0, headers: {}, body: "",
    setHeader(k, v) { this.headers[k] = v; },
    end(b) { this.body = b; } };
}
test("validateLead strips VIN/email, sets 24h expiry", () => {
  const now = Date.now();
  const lead = handler.validateLead({ name: "Maria", glass: "Windshield cracked",
    phone: "416-555-0100", vin: "SECRET", email: "a@b.c", paying: "customer" }, now);
  assert.ok(lead); assert.equal(lead.vin, undefined); assert.equal(lead.email, undefined);
  assert.equal(Date.parse(lead.expires_at) - now, handler.TTL_MS);
  assert.equal(handler.validateLead({ name: "", glass: "x" }, now), null);
  assert.equal(handler.validateLead({ name: "A", glass: "x", phone: "12" }, now), null);
});
test("no store env = honest browser-only, never fake saved", async () => {
  delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.KV_REST_API_URL;
  let res = mockRes();
  await handler({ method: "POST", headers: {}, body: { name: "Maria", glass: "Cracked" } }, res);
  let j = JSON.parse(res.body);
  assert.equal(j.saved, false); assert.equal(j.storage, "browser-only");
  res = mockRes(); await handler({ method: "GET", headers: {} }, res);
  j = JSON.parse(res.body); assert.deepEqual(j.leads, []); assert.equal(j.storage, "browser-only");
  res = mockRes(); await handler({ method: "DELETE", headers: {} }, res);
  assert.equal(res.statusCode, 405);
});
test("shared store path saves via REST (mocked fetch)", async () => {
  process.env.UPSTASH_REDIS_REST_URL = "https://example.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => { calls.push(JSON.parse(opts.body));
    return { ok: true, json: async () => ({ result: 1 }) }; };
  try {
    const res = mockRes();
    await handler({ method: "POST", headers: { "x-forwarded-for": "1.2.3.4" },
      body: { name: "Maria", glass: "Cracked" } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(JSON.parse(res.body).saved, true);
    assert.deepEqual(calls.map(c => c[0]), ["LPUSH", "LTRIM", "EXPIRE"]);
  } finally { global.fetch = realFetch;
    delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.UPSTASH_REDIS_REST_TOKEN; }
});
test("browser helpers build + prune expired demo leads", () => {
  const now = Date.now();
  const lead = demo.buildDemoLead({ name: "Maria", glass: "Cracked" }, now);
  assert.ok(lead && lead.demo);
  assert.equal(demo.buildDemoLead({ name: "", glass: "" }, now), null);
  assert.equal(demo.pruneDemoLeads([lead, { expires_at: new Date(now - 1).toISOString() }], now).length, 1);
});
