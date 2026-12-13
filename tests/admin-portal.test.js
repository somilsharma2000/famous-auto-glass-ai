const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const admin = fs.readFileSync(path.join(root, "apps/web/admin.html"), "utf8");
const demo = fs.readFileSync(path.join(root, "apps/web/demo.html"), "utf8");
const dash = fs.readFileSync(path.join(root, "apps/web/index.html"), "utf8");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));

test("admin portal sections present", () => {
  for (const s of ["Overview","Business settings","Team","Reports","Connections","Knowledge","Privacy"])
    assert.ok(admin.includes(s), s);
});
test("connections honest, no fake connected", () => {
  assert.ok(admin.includes("Setup pending"));
  assert.ok(admin.includes("Prices promised by AI"));
});
test("no demo/sample/provider wording visible pages", () => {
  for (const html of [admin, demo, dash]) {
    const visible = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/src="[^"]*"/g, "");
    assert.ok(!/\b(demo|sample|made-up)\b/i.test(visible));
    assert.ok(!/(livekit|openai|telnyx|twilio|elevenlabs)/i.test(visible));
  }
});
test("admin route + nav links", () => {
  assert.ok(vercel.rewrites.some(r => r.source === "/admin"));
  assert.ok(demo.includes('href="/admin"') && dash.includes('href="/admin"'));
});
test("domain map + audits exist", () => {
  for (const f of ["docs/DOMAIN-MAP.md","docs/CANADA-AGENCY-AUDIT.md","docs/OSS-STACK-RESEARCH.md"])
    assert.ok(fs.statSync(path.join(root, f)).size > 2000, f);
});
