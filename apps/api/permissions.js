'use strict';
/** Role-based custom permissions (founder ruling 2026-12-13).
 * Client business-level control: owner has everything; manager/technician
 * get simple defaults; a per-user `permissions` array in API_TOKENS_JSON /
 * DASHBOARD_USERS_JSON overrides defaults (custom permission per person).
 * AI role can ONLY create calls — never leads/quotes/reports.
 */
const ALL = ['calls.create', 'calls.view', 'leads.view', 'leads.status',
  'quotes.send', 'leads.edit', 'reports.view', 'settings.manage', 'outbox.process'];
const ROLE_DEFAULTS = {
  owner: ALL,
  manager: ['calls.view', 'leads.view', 'leads.status', 'leads.edit', 'quotes.send', 'reports.view'],
  technician: ['calls.view', 'leads.view', 'leads.status', 'leads.edit', 'quotes.send'],
  ai: ['calls.create'],
};
function permissionsFor(auth) {
  if (!auth) return [];
  // F-08 Devil: AI role can never be widened by config override.
  if (auth.role === 'ai') return ['calls.create'];
  if (Array.isArray(auth.permissions)) {
    return auth.permissions.filter((p) => ALL.includes(p));
  }
  return ROLE_DEFAULTS[auth.role] || [];
}
function can(auth, perm) { return permissionsFor(auth).includes(perm); }
const LABELS = {
  'calls.create': 'AI can save new calls', 'calls.view': 'See calls',
  'leads.view': 'See customers', 'leads.status': 'Change job status',
  'quotes.send': 'Send quotation', 'leads.edit': 'Fix customer details', 'reports.view': 'See reports',
  'settings.manage': 'Change settings & team', 'outbox.process': 'Send pending alerts',
};
module.exports = { ALL, ROLE_DEFAULTS, permissionsFor, can, LABELS };
