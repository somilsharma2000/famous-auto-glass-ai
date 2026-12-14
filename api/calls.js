'use strict';
const crypto=require('node:crypto');
const H=require('./_hosted.js');
const LEADS='fag:hosted:leads',ALERTS='fag:hosted:alerts';
async function deliverAlert(alert,env=process.env){
  if(!env.ALERT_WEBHOOK_URL)return{...alert,status:'pending',note:'no alert channel configured'};
  try{const r=await fetch(env.ALERT_WEBHOOK_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'new_lead',lead_id:alert.lead_id,urgency:alert.urgency})});
    return{...alert,status:r.ok?'sent':'failed'};}catch{return{...alert,status:'failed'};}
}
module.exports=async(req,res)=>{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return H.send(res,405,{error:'method not allowed'});}
  const env=H.storeEnv();if(!env)return H.send(res,503,{saved:false,error:'hosted store not configured'});
  if(!process.env.HOSTED_API_TOKEN)return H.send(res,503,{saved:false,error:'hosted api token not configured'});
  if(!H.apiAuthed(req)&&!H.sessionUser(req))return H.send(res,401,{saved:false,error:'unauthorized'});
  const b=await H.readBody(req);if(!b)return H.send(res,422,{saved:false,error:'invalid body'});
  if(b.price_promised_by_ai===true)return H.send(res,422,{saved:false,error:'ai price promise rejected'});
  const provider=H.clean(b.provider_call_id,120);if(!provider)return H.send(res,422,{saved:false,error:'provider_call_id required'});
  const lead={id:'lead-'+crypto.createHash('sha256').update(provider).digest('hex').slice(0,16),provider_call_id:provider,
    name:H.clean(b.name,60),phone:H.clean(b.phone,25),email:H.clean(b.email,120),city:H.clean(b.city,60),
    vehicle:H.clean(b.vehicle||[b.year,b.make,b.model].filter(Boolean).join(' '),100),glass:H.clean(b.glass||b.service,100),
    damage:H.clean(b.damage,200),urgency:['normal','high','accident_related','critical'].includes(b.urgency)?b.urgency:'normal',
    status:'NEW',price_promised_by_ai:false,created_at:new Date().toISOString()};
  if(!lead.name||!lead.phone||!lead.glass)return H.send(res,422,{saved:false,error:'name, phone and glass required'});
  try{
    const first=await H.redis(env,['SET','fag:hosted:call:'+provider,lead.id,'NX','EX',2592000]);
    if(!first)return H.send(res,200,{saved:true,duplicate:true,lead_id:lead.id});
    await H.redis(env,['LPUSH',LEADS,JSON.stringify(lead)]);
    await H.redis(env,['LTRIM',LEADS,0,499]);
    let alert={id:'alert-'+lead.id,lead_id:lead.id,urgency:lead.urgency,status:'pending',created_at:lead.created_at};
    alert=await deliverAlert(alert);
    await H.redis(env,['LPUSH',ALERTS,JSON.stringify(alert)]);
    await H.redis(env,['LTRIM',ALERTS,0,499]);
    return H.send(res,201,{saved:true,duplicate:false,lead,alert_status:alert.status});
  }catch{return H.send(res,502,{saved:false,error:'hosted store unavailable'});}
};
module.exports.deliverAlert=deliverAlert;
