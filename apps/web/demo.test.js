/* Client demo page tests: honest fallback, config safety, token contract.
   Run: node --test apps/web/demo.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const demo = require("./demo.js");

const html = fs.readFileSync(path.join(__dirname, "demo.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "demo.js"), "utf8");

test("no config = not configured (honest fallback, no fake call)", () => {
  assert.deepEqual(demo.resolveConfig("", undefined),
    { configured: false, mode: "none" });
  assert.equal(demo.resolveConfig("", {}).configured, false);
});

test("sandbox id configures demo mode; query beats window config", () => {
  const a = demo.resolveConfig("", { sandboxId: "abc-123_XYZ" });
  assert.equal(a.configured, true);
  assert.equal(a.mode, "sandbox");
  const b = demo.resolveConfig("?sandboxId=query-id-1", { sandboxId: "window-id-1" });
  assert.equal(b.sandboxId, "query-id-1");
});

test("token endpoint must be https (http only on localhost)", () => {
  assert.equal(demo.resolveConfig("?tokenEndpoint=https://api.example.com/token").configured, true);
  assert.equal(demo.resolveConfig("?tokenEndpoint=http://localhost:8787/token").configured, true);
  const bad = demo.resolveConfig("?tokenEndpoint=http://api.example.com/token");
  assert.equal(bad.configured, false);
  assert.equal(bad.mode, "error");
  assert.equal(demo.resolveConfig("?tokenEndpoint=javascript:alert(1)").configured, false);
});

test("secrets in the URL are refused, never used", () => {
  for (const p of ["secret", "apiSecret", "livekitApiSecret", "apiKey", "token"]) {
    const r = demo.resolveConfig(`?sandboxId=abc-123&${p}=whatever`);
    assert.equal(r.configured, false, p);
    assert.equal(r.mode, "error", p);
  }
});

test("bad sandbox id / bad livekit url are rejected", () => {
  assert.equal(demo.resolveConfig("?sandboxId=<script>").configured, false);
  assert.equal(demo.resolveConfig(
    "?tokenEndpoint=https://api.example.com/t&livekitUrl=ws://evil.example.com").configured, false);
  assert.equal(demo.resolveConfig(
    "?tokenEndpoint=https://api.example.com/t&livekitUrl=wss://proj.livekit.cloud").configured, true);
});

test("token response shapes normalize; junk is rejected", () => {
  const cfg = { livekitUrl: "" };
  assert.deepEqual(
    demo.normalizeTokenResponse(
      { serverUrl: "wss://proj.livekit.cloud", participantToken: "abc.def.ghi" }, cfg),
    { url: "wss://proj.livekit.cloud", token: "abc.def.ghi", roomName: "" });
  assert.equal(demo.normalizeTokenResponse(
    { url: "wss://proj.livekit.cloud", token: "abc.def.ghi" }, cfg).token, "abc.def.ghi");
  assert.equal(demo.normalizeTokenResponse(
    { token: "abc.def.ghi" }, { livekitUrl: "wss://proj.livekit.cloud" }).url,
    "wss://proj.livekit.cloud");
  assert.equal(demo.normalizeTokenResponse({ serverUrl: "https://x", participantToken: "abc.def.ghi" }, cfg), null);
  assert.equal(demo.normalizeTokenResponse({ serverUrl: "wss://x.livekit.cloud", participantToken: "has space in it" }, cfg), null);
  assert.equal(demo.normalizeTokenResponse(null, cfg), null);
});

test("requestToken posts room/participant and sends sandbox header", async () => {
  const calls = [];
  const fakeFetch = (url, opts) => {
    calls.push({ url, opts });
    return Promise.resolve({
      ok: true, status: 200,
      json: () => Promise.resolve({
        serverUrl: "wss://proj.livekit.cloud", participantToken: "abc.def.ghi" })
    });
  };
  const conn = await demo.requestToken(
    { mode: "sandbox", sandboxId: "sandbox-123" }, fakeFetch);
  assert.equal(conn.url, "wss://proj.livekit.cloud");
  assert.equal(calls[0].opts.method, "POST");
  assert.equal(calls[0].opts.headers["X-Sandbox-ID"], "sandbox-123");
  const body = JSON.parse(calls[0].opts.body);
  assert.match(body.room_name, /^fag-demo-/);
  assert.match(body.participant_name, /^demo-visitor-/);
});

test("requestToken falls back to older sandbox endpoint, rejects when unconfigured", async () => {
  let n = 0;
  const flaky = () => {
    n++;
    if (n === 1) return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({
      server_url: "wss://proj.livekit.cloud", participant_token: "abc.def.ghi" }) });
  };
  const conn = await demo.requestToken({ mode: "sandbox", sandboxId: "sandbox-123" }, flaky);
  assert.equal(conn.token, "abc.def.ghi");
  assert.equal(n, 2);
  await assert.rejects(() => demo.requestToken({ mode: "none" }, flaky),
    /not configured/);
});

test("page is honest: fallback text, sample labels, never-promise rules", () => {
  assert.match(html, /Demo page — sample details below are not real customers/);
  assert.match(html, /Sample — how a call will go/);
  assert.match(html, /Sample request — not a real customer/);
  assert.match(html, /Talk to AI/);
  assert.match(html, /never promise/i);
  assert.match(html, /No exact price/);
  assert.match(html, /No confirmed booking time and no arrival time/);
  assert.match(html, /made-up details/);
  assert.match(js, /Live voice is not switched on yet/);
  assert.match(js, /has not\s+"?\s*\+?\s*"?joined yet|has not /); // agent-not-joined state exists
});

test("page has no secrets, no CRM jargon, links to technician screen", () => {
  for (const src of [html, js]) {
    assert.doesNotMatch(src, /LIVEKIT_API_SECRET\s*=/);
    assert.doesNotMatch(src, /OPENAI_API_KEY\s*=/);
  }
  assert.doesNotMatch(html, /\b(CRM|pipeline|lead score|conversion)\b/i);
  assert.match(html, /href="\/apps\/web\/index\.html"/);
  assert.match(html, /aria-live="polite"/);
});
