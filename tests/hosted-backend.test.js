'use strict';
const test=require('node:test'),assert=require('node:assert');
const auth=require('../apps/api/auth.js');
// in-memory Redis REST mock + webhook mock
const lists={},sets={};let webhookHits=0;
global.fetch=async(url,opts={})=>{
  if(String(url).includes('webhook.test')){webhookHits++;return{ok:true,json:async()=>({})};}
  const cmd=JSON.parse(opts.body);let result=null;
  if(cmd[0]==='SET'){if(sets[cmd[1]])result=null;else{sets[cmd[1]]=cmd[2];result='OK';}}
  else if(cmd[0]==='LPUSH'){(lists[cmd[1]]??=[]).unshift(cmd[2]);result=lists[cmd[1]].length;}
  else if(cmd[0]==='LTRIM'){lists[cmd[1]]=(lists[cmd[1]]||[]).slice(0,cmd[3]+1);result='OK';}
  else if(cmd[0]==='LRANGE'){result=(lists[cmd[1]]||[]).slice(cmd[2],cmd[3]+1);}
  return{ok:true,json:async()=>({result})};
};
process.env.UPSTASH_REDIS_REST_URL='https://redis.test';process.env.UPSTASH_REDIS_REST_TOKEN='t';
process.env.HOSTED_API_TOKEN='api-token';process.env.SESSION_SECRET='s3cret';
process.env.DASHBOARD_USERS_JSON=JSON.stringify([{username:'owner',password_hash:auth.hashPassword('pw123456'),tenant_id:'fag',role:'owner',user_id:'o1'}]);
const calls=require('../api/calls.js'),leads=require('../api/leads.js'),login=require('../api/auth/login.js'),status=require('../api/alerts/status.js');
function mockRes(){return{headers:{},setHeader(k,v){this.headers[k]=v},end(b){this.body=JSON.parse(b)}};}
async function run(fn,method,body,headers={}){const res=mockRes();await fn({method,body,headers},res);return res;}
const H={authorization:'Bearer api-token'};
test('hosted call saved once, duplicate idempotent, alert pending honest',async()=>{
  const body={provider_call_id:'c1',name:'Alex',phone:'4165550134',glass:'windshield'};
  let r=await run(calls,'POST',body,H);assert.equal(r.statusCode,201);assert.equal(r.body.alert_status,'pending');
  r=await run(calls,'POST',body,H);assert.equal(r.body.duplicate,true);
  r=await run(leads,'GET',null,H);assert.equal(r.body.total,1);
  r=await run(status,'GET',null,H);assert.equal(r.body.pending,1);assert.equal(r.body.sent,0);
});
test('unauthorized and price promise rejected',async()=>{
  assert.equal((await run(calls,'POST',{provider_call_id:'c2',name:'A',phone:'1',glass:'g'},{} )).statusCode,401);
  assert.equal((await run(calls,'POST',{provider_call_id:'c3',name:'A',phone:'4165550134',glass:'g',price_promised_by_ai:true},H)).statusCode,422);
  assert.equal((await run(leads,'GET',null,{})).statusCode,401);
});
test('admin login server: wrong rejected, right session works',async()=>{
  assert.equal((await run(login,'POST',{username:'owner',password:'wrong'})).statusCode,401);
  const r=await run(login,'POST',{username:'owner',password:'pw123456'});assert.equal(r.statusCode,200);
  const lr=await run(leads,'GET',null,{authorization:'Bearer '+r.body.session});assert.equal(lr.statusCode,200);
});
test('alert delivery proof only when channel configured',async()=>{
  process.env.ALERT_WEBHOOK_URL='https://webhook.test/hook';
  const r=await run(calls,'POST',{provider_call_id:'c9',name:'Sam',phone:'4165550199',glass:'rear glass'},H);
  assert.equal(r.body.alert_status,'sent');assert.equal(webhookHits,1);
  delete process.env.ALERT_WEBHOOK_URL;
});
