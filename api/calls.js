'use strict';
const crypto=require('node:crypto');
const H=require('./_hosted.js');
const LEADS='fag:hosted:leads',ALERTS='fag:hosted:alerts';
async function deliverAlert(alert,env=process.env){
  if(!env.ALERT_WEBHOOK_URL)return{...alert,status:'pending',note:'no alert channel configured'};
  try{const r=await fetch(env.ALERT_WEBHOOK_URL,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:'new_lead',lead_id:alert.lead_id,urgency:alert.urgency}),
    signal:AbortSignal.timeout?AbortSignal.timeout(5000):undefined});
    return{...alert,status:r.ok?'sent':'failed',attempts:(alert.attempts||0)+1,last_attempt_at:new Date().toISOString()};}
  catch{return{...alert,status:'failed',attempts:(alert.attempts||0)+1,last_attempt_at:new Date().toISOString()};}
}
function normalizePhone(raw){
  const d=String(raw||'').replace(/\D/g,'');
  if(d.length===10)return{phone:'+1'+d,valid:true};
  if(d.length===11&&d.startsWith('1'))return{phone:'+'+d,valid:true};
  return{phone:H.clean(raw,25),valid:false};
}
function tri(v){return v===true||v==='yes'?true:v===false||v==='no'?false:null;}
function buildLead(b,provider){
  const p=normalizePhone(b.phone);
  const vinRaw=H.clean(b.vin,20).toUpperCase().replace(/[^A-Z0-9]/g,'');
  const vinValid=/^[A-HJ-NPR-Z0-9]{17}$/.test(vinRaw);
  const now=new Date().toISOString();
  const lead={id:'lead-'+crypto.createHash('sha256').update(provider).digest('hex').slice(0,16),
    provider_call_id:provider,name:H.clean(b.name,60),phone:p.phone,phone_valid:p.valid,
    email:H.clean(b.email,120),city:H.clean(b.city,60),
    year:H.clean(String(b.year||''),4),make:H.clean(b.make,40),model:H.clean(b.model,60),trim:H.clean(b.trim,40),
    vehicle:H.clean(b.vehicle||[b.year,b.make,b.model,b.trim].filter(Boolean).join(' '),120),
    vin:vinValid?vinRaw:'',vin_last4:vinRaw?vinRaw.slice(-4):'',
    vin_status:vinValid?(b.vin_confirmed?'confirmed':'given_unconfirmed'):vinRaw?'unverified':'not_given',
    glass:H.clean(b.glass||b.service,100),damage:H.clean(b.damage,300),
    features:{camera_adas:tri(b.camera_adas),rain_sensor:tri(b.rain_sensor),heated_glass:tri(b.heated_glass),hud:tri(b.hud)},
    mobile_service:tri(b.mobile_service),nearest_intersection:H.clean(b.nearest_intersection,120),
    insurance:tri(b.insurance),preferred_timing:H.clean(b.preferred_timing,80),
    message_consent:tri(b.message_consent),summary:H.clean(b.summary,500),
    call_outcome:['completed','dropped','transferred','voicemail'].includes(b.call_outcome)?b.call_outcome:'completed',
    urgency:['normal','high','accident_related','critical'].includes(b.urgency)?b.urgency:'normal',
    status:'NEW',price_promised_by_ai:false,version:1,created_at:now,updated_at:now,
    duration_sec:Math.max(0,Number(b.duration_sec)||0)};
  const costPerMin=Math.max(1,Number(process.env.COST_PER_MIN_CENTS)||8);
  const perCallCap=Math.max(1,Number(process.env.PER_CALL_COST_CAP_CENTS)||80);
  const maxCallSec=Math.max(60,Number(process.env.MAX_CALL_SEC)||600);
  lead.billable_sec=Math.min(lead.duration_sec,maxCallSec,Math.floor(perCallCap/costPerMin*60));
  lead.est_cost_cents=Math.min(perCallCap,Math.ceil(lead.billable_sec/60*costPerMin));
  lead.cost_is_estimate=true;
  lead.cost_flags=[...(lead.duration_sec>maxCallSec?['over_max_duration']:[]),
    ...(lead.duration_sec>Math.floor(perCallCap/costPerMin*60)?['per_call_cost_cap']:[])];
  lead.missing_fields=[['name',lead.name],['phone',p.valid?lead.phone:''],['glass',lead.glass],
    ['vehicle',lead.vehicle],['city',lead.city]].filter(([,v])=>!v).map(([k])=>k);
  if(lead.vin_status==='unverified')lead.missing_fields.push('vin_check');
  lead.complete=lead.missing_fields.length===0;
  lead.callback_possible=p.valid;
  return lead;
}
function publicLead(lead){if(!lead)return lead;const{vin,...rest}=lead;
  return{...rest,vin_masked:vin?'…'+vin.slice(-4):''};}
module.exports=async(req,res)=>{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return H.send(res,405,{error:'method not allowed'});}
  const env=H.storeEnv();if(!env)return H.send(res,503,{saved:false,error:'hosted store not configured'});
  if(!process.env.HOSTED_API_TOKEN)return H.send(res,503,{saved:false,error:'hosted api token not configured'});
  if(!H.apiAuthed(req)&&!H.sessionUser(req))return H.send(res,401,{saved:false,error:'unauthorized'});
  const b=await H.readBody(req);if(!b)return H.send(res,422,{saved:false,error:'invalid body'});
  if(b.price_promised_by_ai===true||b.insurance_promised_by_ai===true||b.appointment_confirmed_by_ai===true)
    return H.send(res,422,{saved:false,error:'ai promise rejected'});
  const provider=H.clean(b.provider_call_id,120);if(!provider)return H.send(res,422,{saved:false,error:'provider_call_id required'});
  // Owner rule: a dropped/partial call is still an enquiry. Save what we
  // have, flag what is missing — never reject a real customer for an
  // incomplete conversation.
  const lead=buildLead(b,provider);
  let claimed=false,leadPushed=false;
  try{
    const first=await H.redis(env,['SET','fag:hosted:call:'+provider,lead.id,'NX','EX',2592000]);
    if(!first){
      const rows=(await H.redis(env,['LRANGE',LEADS,0,499]))||[];
      const existing=rows.map(r=>{try{return JSON.parse(r)}catch{return null}}).find(l=>l&&l.id===lead.id);
      return H.send(res,200,{saved:true,duplicate:true,lead_id:lead.id,lead:publicLead(existing||null)});
    }
    claimed=true;
    await H.redis(env,['LPUSH',LEADS,JSON.stringify(lead)]);leadPushed=true;
    await H.redis(env,['LTRIM',LEADS,0,499]);
    // Monthly cap: count estimated spend atomically. Lead is NEVER
    // rejected for budget — cap triggers alert + human fallback.
    let monthlySpend=null,budgetExceeded=false;
    try{const mk='fag:hosted:spend:'+lead.created_at.slice(0,7);
      monthlySpend=await H.redis(env,['INCRBY',mk,lead.est_cost_cents]);
      if(monthlySpend===lead.est_cost_cents)await H.redis(env,['EXPIRE',mk,3456000]);
      budgetExceeded=monthlySpend>=(Number(process.env.MONTHLY_BUDGET_CENTS)||15000);
    }catch{}
    let alert={id:'alert-'+lead.id,lead_id:lead.id,urgency:lead.urgency,status:'pending',attempts:0,created_at:lead.created_at};
    alert=await deliverAlert(alert);
    try{await H.redis(env,['LPUSH',ALERTS,JSON.stringify(alert)]);await H.redis(env,['LTRIM',ALERTS,0,499]);}
    catch{alert={...alert,status:'pending',note:'alert record failed; lead saved'};}
    return H.send(res,201,{saved:true,duplicate:false,lead:publicLead(lead),alert_status:alert.status,
      monthly_est_spend_cents:monthlySpend,budget_exceeded:budgetExceeded,
      budget_action:budgetExceeded?'alert_and_human_fallback':'continue'});
  }catch{
    // If the lead never landed, release the idempotency claim so a retry
    // can save it — otherwise retry would falsely report "duplicate saved".
    if(claimed&&!leadPushed){try{await H.redis(env,['DEL','fag:hosted:call:'+provider]);}catch{}}
    return H.send(res,502,{saved:false,error:'hosted store unavailable'});
  }
};
module.exports.deliverAlert=deliverAlert;
module.exports.buildLead=buildLead;
module.exports.publicLead=publicLead;
