/* Batch 3: demo->dashboard journey honesty, sample sync, dialogue sync. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(R, f), "utf8");
const demoHtml = read("apps/web/demo.html"), demoJs = read("apps/web/demo.js");
const dash = read("apps/web/index.html");
const agent = read("apps/voice-agent/agent.py");
const behaviour = read("packages/business-rules/behaviour.md");

test("demo journey honest: voice alone saves nothing, confirm+save shows DEMO on dashboard", () => {
  assert.match(demoHtml, /Save demo request/);
  assert.match(demoHtml, /Nothing is saved from your voice alone/);
  assert.match(demoHtml, /deletes itself in 24 hours/);
  assert.match(demoJs, /Saved in this browser/);
  assert.match(dash, /fag_demo_leads/);
  assert.doesNotMatch(demoHtml + demoJs, /female voice/i);
});

test("sample call: phone asked + read back before car, summary close", () => {
  const iPhone = demoHtml.indexOf("best number to call you back");
  const iCar = demoHtml.indexOf("Which car is it");
  assert.ok(iPhone > 0 && iPhone < iCar);
  assert.match(demoHtml, /Did I get everything right/);
});

test("dashboard samples obey rules: no busy/another-call, no exact 10s, recording off", () => {
  assert.doesNotMatch(dash, /team is busy|on another call|rang 10 seconds|recording plays here/);
  assert.doesNotMatch(dash, /What is your name and the car|Which car is it, and which city/);
  assert.doesNotMatch(dash, /Yes, mobile service is available|Mobile service is available\./);
  assert.match(dash, /Call recording is off/);
  // Maria sample synced between demo card and dashboard
  assert.match(dash, /Windshield cracked/);
  assert.doesNotMatch(dash, /Back glass broken/);
});

test("dashboard WhatsApp: VIN masked, +1 normalize, reports real count", () => {
  assert.match(dash, /slice\(-4\)/);
  assert.doesNotMatch(dash, /"\\nVIN: " \+ \(r\.vin \|\|/);
  assert.match(dash, /waPhone/);
  assert.match(dash, /d\.price_promised_by_ai/);
  assert.doesNotMatch(dash, /b\(0, "Prices promised by AI"\)/);
});

test("dialogue sync: English only, 911, one question, VIN last", () => {
  assert.match(behaviour, /English only for now/);
  assert.doesNotMatch(behaviour, /switch to\n  Punjabi|If they speak Punjabi, switch/);
  assert.match(agent, /ENGLISH ONLY for now/);
  assert.match(agent, /call 911 now/);
  assert.match(agent, /VIN optional last/);
  assert.match(agent, /ONE question at a time/);
});
