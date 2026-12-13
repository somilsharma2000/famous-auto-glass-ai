'use strict';
/* Usage: node apps/api/hash-password.js 'password' -> scrypt hash for DASHBOARD_USERS_JSON.
   Run locally only; never commit the password or paste it in chat. */
const { hashPassword } = require('./auth');
if (!process.argv[2]) { console.error('usage: node hash-password.js <password>'); process.exit(1); }
console.log(hashPassword(process.argv[2]));
