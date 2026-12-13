const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const html = fs.readFileSync(__dirname + '/../apps/web/index.html', 'utf8');
const admin = fs.readFileSync(__dirname + '/../apps/web/admin.html', 'utf8');

test('U7 polling + stale banner, pauses when hidden', () => {
  assert.match(html, /setInterval/); assert.match(html, /document\.hidden/);
  assert.match(html, /Connection lost — this screen may be old/);
  assert.match(html, /new customer request\(s\) just came in/);
});
test('U11 call tap does not mark CONTACTED; popup + consent gates', () => {
  const call = html.slice(html.indexOf('function callCustomer'), html.indexOf('function listenDemo'));
  assert.doesNotMatch(call, /CONTACTED/);
  assert.match(html, /allow pop-ups/);
  assert.match(html, /Customer said no to messages/);
});
test('U13 Toronto TZ, night, timing/consent mapped, total shown', () => {
  assert.match(html, /America\/Toronto/); assert.match(html, /preferred_timing/);
  assert.match(html, /message_consent === true/); assert.match(html, /json\.total/);
  assert.match(html, /limit=200/);
});
test('U19 keyboard card + Escape; admin device-local honest', () => {
  assert.match(html, /e\.key === "Escape"/); assert.match(html, /data-card-id/);
  assert.match(admin, /saved on this device/);
});
