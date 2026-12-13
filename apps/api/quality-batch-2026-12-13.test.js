'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const wa = require('./whatsapp');
const root = path.join(__dirname, '..', '..');
const demo = fs.readFileSync(path.join(root, 'apps/web/demo.html'), 'utf8');
const dash = fs.readFileSync(path.join(root, 'apps/web/index.html'), 'utf8');

test('whatsapp number gets Canada/US country code', () => {
  assert.match(wa.waLink('647-555-0123', 'hi'), /^https:\/\/wa\.me\/16475550123\?/);
  assert.match(wa.waLink('+1 647 555 0123', 'hi'), /^https:\/\/wa\.me\/16475550123\?/);
});

test('team summary masks VIN, plain urgency', () => {
  const t = wa.teamSummaryText({ vehicle_vin: '2T1BURHE0JC123456', vehicle_vin_status: 'verified', urgency_class: 'critical_safety' });
  assert.doesNotMatch(t, /2T1BURHE0JC123456/);
  assert.match(t, /…3456/);
  assert.match(t, /safety — call now/);
  assert.doesNotMatch(t, /critical_safety/);
});

test('demo: one question at a time, Sunday unconfirmed, VIN mentioned', () => {
  assert.doesNotMatch(demo, /What is your name, and which car/);
  assert.doesNotMatch(demo, /Sunday 10 AM to 4 PM works/);
  assert.doesNotMatch(demo, /Sunday/); // excess info removed, founder ruling
  assert.match(demo, /VIN/);
  assert.doesNotMatch(demo, /person can always\s+take over/);
  assert.doesNotMatch(demo, /No customer call is lost/);
});

test('dashboard: login never sent to link-supplied address, no sample fallback', () => {
  assert.match(dash, /localhost\|127/);
  assert.doesNotMatch(dash, /showing sample demo/);
  assert.doesNotMatch(dash, /lead\(s\) from backend|Transcript not saved/);
});
