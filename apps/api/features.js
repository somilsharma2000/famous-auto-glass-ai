'use strict';
/**
 * Prompts 2-3 missing features — SEPARATE departments, no mix-veg.
 * Dept A financial controls | Dept B revenue recovery | Dept C intelligence.
 * Pure logic, unit-testable. Costs are ESTIMATES until provider invoices
 * reconcile (audit FL: never present estimate as actual bill).
 */

// ---------- Dept A: Financial controls (FL01-FL15) ----------
function financialConfig(env = process.env) {
  const num = (k, d) => { const v = Number(env[k]); return Number.isFinite(v) && v > 0 ? v : d; };
  return {
    maxCallSec: num('MAX_CALL_SEC', 600),          // FL01 long-call cap
    silenceTimeoutSec: num('SILENCE_TIMEOUT_SEC', 20), // FL02
    maxRetries: num('MAX_RETRIES', 5),             // FL13 retry cap
    costPerMinCents: num('COST_PER_MIN_CENTS', 15), // estimate, CAD cents
    dailyBudgetCents: num('DAILY_BUDGET_CENTS', 5000),
    monthlyBudgetCents: num('MONTHLY_BUDGET_CENTS', 15000), // hard monthly cap (estimate)
    perCallCostCapCents: num('PER_CALL_COST_CAP_CENTS', 150), // hard per-call cap
  };
}
function assessCall(input = {}, cfg = financialConfig()) {
  const duration = Math.max(0, Number(input.duration_sec) || 0);
  const silence = Math.max(0, Number(input.silence_sec) || 0);
  const retries = Math.max(0, Number(input.retry_attempt) || 0);
  const flags = [];
  if (duration > cfg.maxCallSec) flags.push('over_max_duration');
  if (silence >= cfg.silenceTimeoutSec) flags.push('silence_timeout');
  if (retries > cfg.maxRetries) flags.push('retry_cap_exceeded');
  // Billable capped by BOTH max duration and per-call cost cap.
  const capSec = Math.floor((cfg.perCallCostCapCents / cfg.costPerMinCents) * 60);
  const billableSec = Math.min(duration, cfg.maxCallSec, capSec);
  const estCostCents = Math.min(cfg.perCallCostCapCents,
    Math.ceil((billableSec / 60) * cfg.costPerMinCents));
  if (duration > capSec) flags.push('per_call_cost_cap');
  return { duration_sec: duration, billable_sec: billableSec, est_cost_cents: estCostCents,
    cost_is_estimate: true, flags,
    action: flags.includes('silence_timeout') ? 'end_call_silence'
      : flags.includes('over_max_duration') ? 'wrap_up_and_end' : 'continue' };
}

// ---------- Dept C: Intelligence basics ----------
const URGENT = /\b(today|urgent|asap|right away|accident|crash|unsafe|can'?t drive|shattered|break[- ]?in|stolen)\b/i;
const KNOWLEDGE_GAP = /\b(do you|can you|are you able|how much|warranty|guarantee|open on|hours|location|address)\b/i;
function classifyIntelligence(input = {}) {
  const text = String(input.summary_two_lines_plain || input.text || '');
  let intent = input.intent || 'quotation';
  if (/\b(callback|call me back|call back)\b/i.test(text)) intent = 'callback';
  else if (/\b(complain|complaint|unhappy|refund|bad service)\b/i.test(text)) intent = 'complaint';
  else if (/\b(price|quote|quotation|cost|estimate)\b/i.test(text)) intent = 'quotation';
  else if (/\b(book|appointment|schedule|come today|fix it)\b/i.test(text)) intent = 'booking_request';
  const urgency = /\b(accident|crash|injured|hurt)\b/i.test(text) ? 'accident_related'
    : URGENT.test(text) ? 'high_priority' : (input.urgency_class || 'normal');
  const missing = Array.isArray(input.missing_fields) ? input.missing_fields : [];
  return { intent, urgency_suggested: urgency,
    // Knowledge gap = caller asked something AI must not invent (price/hours/warranty).
    knowledge_gap: KNOWLEDGE_GAP.test(text) && !input.knowledge_answered,
    confidence: missing.length === 0 && text ? 'high' : missing.length <= 2 ? 'medium' : 'low',
    note: 'Suggestion only — technician can correct. Never a verified fact.' };
}

// ---------- Dept B: Revenue recovery ----------
function recoveryReasons(lead, nowMs = Date.now()) {
  const reasons = [];
  const ageMin = (nowMs - Date.parse(lead.created_at)) / 60000;
  const open = !['CLOSED', 'CANCELLED', 'DECLINED', 'APPROVED'].includes(lead.status);
  if (!open) return reasons;
  const missing = Array.isArray(lead.missing_fields) ? lead.missing_fields : [];
  if (missing.length >= 2 && ageMin >= 15) reasons.push('abandoned_or_partial');
  if (lead.status === 'NEW' && ageMin >= 30) reasons.push('missed_no_contact_30m');
  if (lead.status === 'NEW' && !lead.assigned_to) reasons.push('unassigned');
  if (lead.follow_up_at && Date.parse(lead.follow_up_at) <= nowMs) reasons.push('callback_due');
  if (lead.status === 'UNREACHABLE') reasons.push('unreachable_retry');
  if (lead.status === 'QUOTE_SENT' && ageMin >= 24 * 60) reasons.push('quote_no_reply_24h');
  return reasons;
}
function conversionFunnel(counts = {}) {
  const leads = counts.leads || 0, quoted = counts.quoted || 0,
    approved = counts.approved || 0, jobs = counts.jobs || 0;
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return { leads, quoted, approved, jobs,
    lead_to_quote_pct: pct(quoted, leads), quote_to_approved_pct: pct(approved, quoted),
    lead_to_job_pct: pct(jobs, leads) };
}
function budgetStatus(spendCents, cfg = financialConfig()) {
  const spend = Math.max(0, Number(spendCents) || 0);
  return { spend_cents: spend, monthly_budget_cents: cfg.monthlyBudgetCents,
    monthly_alert: spend >= cfg.monthlyBudgetCents * 0.8,
    monthly_exceeded: spend >= cfg.monthlyBudgetCents,
    // Budget hit = alert + human fallback, never silent AI off / lost lead.
    action: spend >= cfg.monthlyBudgetCents ? 'alert_and_human_fallback'
      : spend >= cfg.monthlyBudgetCents * 0.8 ? 'alert_owner' : 'continue' };
}
module.exports = { financialConfig, assessCall, budgetStatus, classifyIntelligence, recoveryReasons, conversionFunnel };
