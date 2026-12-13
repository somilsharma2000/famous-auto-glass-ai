/* Client demo tests: branded only, no login, no provider/stack reveal,
   honest fallback, voice endpoint contract. Run: node --test apps/web/demo.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const demo = require("./demo.js");
const html = fs.readFileSync(path.join(__dirname, "demo.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "demo.js"), "utf8");

test("no config = not configured (honest fallback, no fake call)", () => {
  assert.deepEqual(demo.resolveConfig("", undefined), { configured: false, mode: "none" });
});

test("voice endpoint from server config only, must be https", () => {
  assert.equal(demo.resolveConfig("", { voiceEndpoint: "https://api.example.com/demo/token" }).configured, true);
  assert.equal(demo.resolveConfig("", { voiceEndpoint: "http://api.example.com/demo/token" }).mode, "error");
  // Query params cannot configure voice (client link stays clean).
  assert.equal(demo.resolveConfig("?voiceEndpoint=https://api.example.com/x", {}).configured, false);
  // Same-origin serverless endpoint via tokenEndpoint.
  const rel = demo.resolveConfig("", { tokenEndpoint: "/api/demo/token" });
  assert.equal(rel.configured, true);
  assert.equal(rel.voiceEndpoint, "/api/demo/token");
  assert.equal(demo.resolveConfig("", { tokenEndpoint: "//evil.example.com/x" }).mode, "error");
});

test("secrets in the URL are refused", () => {
  for (const p of ["secret", "apiSecret", "apiKey", "token"]) {
    assert.equal(demo.resolveConfig(`?${p}=whatever`, {}).mode, "error", p);
  }
});

test("session response normalizes; junk rejected", () => {
  assert.deepEqual(demo.normalizeTokenResponse(
    { url: "wss://voice.example.com", token: "abc.def.ghi" }, {}),
    { url: "wss://voice.example.com", token: "abc.def.ghi", roomName: "" });
  assert.equal(demo.normalizeTokenResponse({ url: "https://x", token: "abc.def.ghi" }, {}), null);
  assert.equal(demo.normalizeTokenResponse(null, {}), null);
});

test("requestToken posts to our endpoint only", async () => {
  const calls = [];
  const fakeFetch = (url, opts) => { calls.push({ url, opts });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(
      { url: "wss://voice.example.com", token: "abc.def.ghi" }) }); };
  const conn = await demo.requestToken(
    { mode: "voice", voiceEndpoint: "https://api.example.com/demo/token" }, fakeFetch);
  assert.equal(conn.url, "wss://voice.example.com");
  assert.equal(calls[0].url, "https://api.example.com/demo/token");
  await assert.rejects(() => demo.requestToken({ mode: "none" }, fakeFetch), /not configured/);
});

test("client page: branded, no login, no provider/stack names", () => {
  assert.match(html, /Famous Auto Glass/);
  assert.doesNotMatch(html + js, /livekit|openai|twilio|telnyx|elevenlabs|vapi|retell/i);
  assert.doesNotMatch(html, /type="password"|sign in|log in/i);
  assert.doesNotMatch(html + js, /builder|cloud\.livekit|API_SECRET\s*=|API_KEY\s*=/i);
});

test("page live-ready: no demo wording visible, never-promise kept", () => {
  assert.doesNotMatch(html.replace(/demo(-config)?\.js/g, ""), /demo|sample|made-up/i);
  assert.doesNotMatch(js, /made-up|Save demo|DEMO request|English demo/);
  assert.match(html, /AI receptionist is on/);
  assert.match(html, /Technician\s+always confirms the price|always confirms the price/);
  assert.match(js, /Live — tap Talk to AI/);
});

const dash = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
test("adopted: pipeline, filters, search, one next step per card", () => {
  for (const x of ["New", "Quoted", "Booked", "Done", "Urgent", "Follow-up", "Unassigned",
    "Search name, phone, car, city", "pipelineStage", "nextStep", "isFollowUp", "onSearch", "setFilter", "setStage"])
    assert.ok(dash.includes(x), x);
  assert.match(dash, /Next step: Call now/);
  assert.match(dash, /Not assigned yet/);
});
test("simplified: one Talk screen, VIN helper, 911, no excess sections", () => {
  for (const x of ["17 characters, on the dashboard or driver door", "call 911 first",
    "Talk to AI", "Technician screen", "Admin"])
    assert.ok(html.includes(x), x);
  for (const x of ["How a call goes", "What the AI", "Maria G", "Try saying"])
    assert.ok(!html.includes(x), x);
  assert.match(dash, /Technician confirms price/);
  assert.doesNotMatch(dash, /livekit|openai|twilio|telnyx|elevenlabs/i);
});
test("client brand tokens: red glass cards, floating pill nav, pill buttons", () => {
  for (const page of [html, dash]) {
    assert.match(page, /#AA0019/); assert.match(page, /#F5F5F6/); assert.match(page, /#17191D/);
    assert.match(page, /border-radius:24px/); assert.match(page, /backdrop-filter:blur/);
    assert.match(page, /\.topnav\{position:sticky;top:12px[^}]*border-radius:999px/);
    assert.match(page, /class="accent"/);
    assert.doesNotMatch(page, /#ff8a1e|#f06400|black\/orange/);
  }
  assert.match(html, /\.btn-talk\{[^}]*border-radius:999px[^}]*font-size:25px/);
});

test("talk reliability: withTimeout rejects, never spins forever", async () => {
  await assert.rejects(() => demo.withTimeout(new Promise(() => {}), 20, "connection"), /timed out/);
  assert.equal(await demo.withTimeout(Promise.resolve(7), 1000, "x"), 7);
  assert.match(js, /AGENT_WAIT_MS = 20000/);
  assert.match(js, /Try again — Talk to AI/);
});
