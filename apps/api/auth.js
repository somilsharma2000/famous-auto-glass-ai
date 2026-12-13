'use strict';
/** Dashboard login: scrypt password hashes + HMAC session tokens.
 * Env DASHBOARD_USERS_JSON='[{"username":"owner","password_hash":"scrypt:...",
 *   "tenant_id":"famous-auto-glass","role":"owner","user_id":"owner-1"}]'
 * Env SESSION_SECRET required for login. Generate hash: node apps/api/hash-password.js
 * No users/secret configured = login disabled (503), bearer tokens still work.
 */
const crypto = require('node:crypto');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt:${salt.toString('base64')}:${hash.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [, saltB64, hashB64] = String(stored).split(':');
    const expected = Buffer.from(hashB64, 'base64');
    const got = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length);
    return crypto.timingSafeEqual(got, expected);
  } catch { return false; }
}
function signSession(user, secret, ttlSec = 12 * 3600) {
  const payload = Buffer.from(JSON.stringify({ tenant_id: user.tenant_id, role: user.role,
    user_id: user.user_id, permissions: user.permissions || null, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function verifySession(token, secret) {
  if (!token || !secret) return null;
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const u = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!u.exp || u.exp < Math.floor(Date.now() / 1000)) return null;
    if (!['owner', 'manager', 'technician'].includes(u.role)) return null; // AI never logs in
    return { tenant_id: u.tenant_id, role: u.role, user_id: u.user_id, permissions: u.permissions || null };
  } catch { return null; }
}
function loadUsers(env = process.env) {
  try { return JSON.parse(env.DASHBOARD_USERS_JSON || '[]'); } catch { return []; }
}
module.exports = { hashPassword, verifyPassword, signSession, verifySession, loadUsers };
