'use strict';
// Structured JSON logging (Phase 2). One line per event, no PII/secrets:
// keys matching token/secret/password/phone/email/vin are redacted, long
// strings truncated. LOG_LEVEL=error|warn|info (default info); tests set silent.
const LEVELS = { error: 0, warn: 1, info: 2 };
const SENSITIVE = /token|secret|password|authorization|phone|email|vin/i;
function redact(v, key) {
  if (key && SENSITIVE.test(key)) return '[redacted]';
  if (typeof v === 'string') return v.length > 200 ? v.slice(0, 200) + '…' : v;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => redact(x));
  if (v && typeof v === 'object') {
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = redact(x, k); return o;
  }
  return v;
}
function log(level, event, fields) {
  if (process.env.LOG_LEVEL === 'silent') return;
  const max = LEVELS[process.env.LOG_LEVEL] ?? 2;
  if ((LEVELS[level] ?? 2) > max) return;
  const line = { ts: new Date().toISOString(), level, event,
    deploy_sha: process.env.DEPLOY_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null,
    ...redact(fields || {}) };
  (level === 'error' ? console.error : console.log)(JSON.stringify(line));
}
module.exports = { log, redact };
