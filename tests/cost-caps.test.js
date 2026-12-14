'use strict';
const test=require('node:test'),assert=require('node:assert');
const feat=require('../apps/api/features.js');
test('per-call cost cap enforced in estimate',()=>{
  const cfg=feat.financialConfig({COST_PER_MIN_CENTS:'15',PER_CALL_COST_CAP_CENTS:'75',MAX_CALL_SEC:'600'});
  const r=feat.assessCall({duration_sec:3600},cfg);
  assert.ok(r.est_cost_cents<=75);assert.ok(r.flags.includes('per_call_cost_cap'));
});
test('monthly budget status alert + exceeded action',()=>{
  const cfg=feat.financialConfig({MONTHLY_BUDGET_CENTS:'15000'});
  assert.equal(feat.budgetStatus(100,cfg).action,'continue');
  assert.equal(feat.budgetStatus(13000,cfg).action,'alert_owner');
  assert.equal(feat.budgetStatus(15000,cfg).action,'alert_and_human_fallback');
  assert.equal(feat.budgetStatus(15000,cfg).monthly_exceeded,true);
});
