'use strict';
const test=require('node:test'),assert=require('node:assert');
const auth=require('../apps/api/auth.js');
const lists={},sets={};let webhookHits=0,failNextLeadPush=false;
global.fetch=async(url,opts={})=>{
  if(String(url).includes('webhook.test')){webhookHits++;return{ok:true,json:async()=>({})};}
  const cmd=JSON.parse(opts.body);let result=null;
  if(cmd[0]==='SET'){if(sets[cmd[1]])result=null;else{sets[cmd[1]]=cmd[2];result='OK';}}
  else if(cmd[0]==='DEL'){delete sets[cmd[1]];result=1;}
  else if(cmd[0]==='LPUSH'){
    if(failNextLeadPush&&cmd[1]==='fag:hosted:leads'){failNextLeadPush=false;return{ok:false,status:500,json:async()=>({})};}
    (lists[cmd[1]]??=[]).unshift(cmd[2]);result=lists[cmd[1]].length;}
  else if(cmd[0]==='LTRIM'){lists[cmd[1]]=(lists[cmd[1]]||[]).slice(0,cmd[3]+1);result='OK';}
  else if(cmd[0]==='LRANGE'){result=(lists[cmd[1]]||[]).slice(cmd[2],cmd[3]+1);}
  else if(cmd[0]==='INCRBY'){sets[cmd[1]]=(sets[cmd[1]]||0)+cmd[2];result=sets[cmd[1]];}
  else if(cmd[0]==='EXPIRE'){result=1;}
  else if(cmd[0]==='LSET'){lists[cmd[1]][cmd[2]]=cmd[3];result='OK';}
  return{ok:true,json:async()=>({result})};
};
process.env.UPSTASH_REDIS_REST_URL='https://redis.test';process.env.UPSTASH_REDIS_REST_TOKEN='t';
process.env.HOSTED_API_TOKEN='tok';process.env.SESSION_SECRET='s3cret';
process.env.DASHBOARD_USERS_JSON=JSON.stringify([{username:'owner',password_hash:auth.hashPassword('pw123456'),tenant_id:'fag',role:'owner',user_id:'o1'}]);
const calls=require('../api/calls.js'),leads=require('../api/leads.js'),
  login=require('../api/auth/login.js'),retry=require('../api/alerts/retry.js');
function mockRes(){return{headers:{},setHeader(k,v){this.headers[k]=v},end(b){this.body=JSON.parse(b)}};}
async function run(fn,method,body,headers={},url='/'){const res=mockRes();await fn({method,body,headers,url},res);return res;}
const H={authorization:'Bearer tok'};

test('customer: dropped partial call still saved, missing flagged, phone normalized',async()=>{
  const r=await run(calls,'POST',{provider_call_id:'drop1',phone:'416-555-0134',glass:'windshield',call_outcome:'dropped'},H);
  assert.equal(r.statusCode,201);assert.equal(r.body.lead.phone,'+14165550134');
  assert.equal(r.body.lead.complete,false);assert.ok(r.body.lead.missing_fields.includes('name'));
  assert.equal(r.body.lead.callback_possible,true);
});
test('customer: quotation fields kept, VIN masked in response, bad VIN quarantined',async()=>{
  const r=await run(calls,'POST',{provider_call_id:'q1',name:'Sam',phone:'6475550199',city:'Toronto',
    year:2022,make:'Toyota',model:'Camry',glass:'windshield',vin:'1HGCM82633A004352',vin_confirmed:true,
    camera_adas:true,mobile_service:true,nearest_intersection:'Yonge & Bloor',insurance:false,
    preferred_timing:'today evening',message_consent:true},H);
  assert.equal(r.statusCode,201);assert.equal(r.body.lead.vin,undefined);
  assert.equal(r.body.lead.vin_masked,'…4352');assert.equal(r.body.lead.vin_status,'confirmed');
  assert.equal(r.body.lead.features.camera_adas,true);assert.equal(r.body.lead.complete,true);
  const bad=await run(calls,'POST',{provider_call_id:'q2',name:'Jo',phone:'6475550111',glass:'rear',vin:'SHORT'},H);
  assert.equal(bad.body.lead.vin_status,'unverified');assert.ok(bad.body.lead.missing_fields.includes('vin_check'));
});
test('owner: insurance/appointment AI promises rejected like price',async()=>{
  assert.equal((await run(calls,'POST',{provider_call_id:'p1',insurance_promised_by_ai:true},H)).statusCode,422);
  assert.equal((await run(calls,'POST',{provider_call_id:'p2',appointment_confirmed_by_ai:true},H)).statusCode,422);
});
test('owner: store failure releases claim so retry truly saves',async()=>{
  failNextLeadPush=true;
  const body={provider_call_id:'retry1',name:'Alex',phone:'4165550134',glass:'windshield'};
  assert.equal((await run(calls,'POST',body,H)).statusCode,502);
  const r=await run(calls,'POST',body,H);
  assert.equal(r.statusCode,201);assert.equal(r.body.duplicate,false);
  const dup=await run(calls,'POST',body,H);
  assert.equal(dup.body.duplicate,true);assert.equal(dup.body.lead.name,'Alex');
});
test('owner: lead lifecycle PATCH with human quote, version guard, bad transition',async()=>{
  const list=await run(leads,'GET',null,H,'/api/leads?limit=10');
  const lead=list.body.leads.find(l=>l.provider_call_id==='q1');
  assert.equal((await run(leads,'PATCH',{id:lead.id,status:'DONE'},H)).statusCode,422);
  assert.equal((await run(leads,'PATCH',{id:lead.id,status:'QUOTED'},H)).statusCode,422);
  const q=await run(leads,'PATCH',{id:lead.id,status:'QUOTED',quote_amount_cad:450,version:lead.version},H);
  assert.equal(q.statusCode,200);assert.equal(q.body.lead.quote_amount_cad,450);
  assert.equal((await run(leads,'PATCH',{id:lead.id,status:'BOOKED',booked_at:new Date(Date.now()+86400000).toISOString(),version:lead.version},H)).statusCode,409);
  const bk=await run(leads,'PATCH',{id:lead.id,status:'BOOKED',booked_at:new Date(Date.now()+86400000).toISOString(),version:q.body.lead.version,assigned_to:'tech-1'},H);
  assert.equal(bk.statusCode,200);assert.equal(bk.body.lead.assigned_to,'tech-1');
  assert.equal((await run(leads,'PATCH',{id:lead.id,status:'DONE'}, {})).statusCode,401);
});
test('owner: alert retry honest without channel, delivers with channel',async()=>{
  delete process.env.ALERT_WEBHOOK_URL;
  let r=await run(retry,'POST',{},H);
  assert.equal(r.body.retried,0);assert.equal(r.body.channel_configured,false);
  process.env.ALERT_WEBHOOK_URL='https://webhook.test/hook';
  r=await run(retry,'POST',{},H);
  assert.ok(r.body.retried>=1);assert.equal(r.body.sent,r.body.retried);assert.ok(webhookHits>=1);
  delete process.env.ALERT_WEBHOOK_URL;
});
test('owner: login rate limited after repeated failures',async()=>{
  login._failures.clear();
  for(let i=0;i<8;i++)
    assert.equal((await run(login,'POST',{username:'owner',password:'wrong'})).statusCode,401);
  assert.equal((await run(login,'POST',{username:'owner',password:'pw123456'})).statusCode,429);
  login._failures.clear();
  assert.equal((await run(login,'POST',{username:'owner',password:'pw123456'})).statusCode,200);
});

test('cost caps: per-call capped, monthly exceeded flags but lead saved',async()=>{
  process.env.MONTHLY_BUDGET_CENTS='10';
  const r=await run(calls,'POST',{provider_call_id:'cap1',name:'Cap',phone:'4165550100',glass:'windshield',duration_sec:3600},H);
  assert.equal(r.statusCode,201);assert.ok(r.body.lead.est_cost_cents<=80);
  assert.ok(r.body.lead.cost_flags.includes('per_call_cost_cap'));
  assert.equal(r.body.budget_exceeded,true);
  assert.equal(r.body.budget_action,'alert_and_human_fallback');
  delete process.env.MONTHLY_BUDGET_CENTS;
});
