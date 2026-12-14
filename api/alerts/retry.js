'use strict';
const H=require('../_hosted.js');
const {deliverAlert}=require('../calls.js');
const ALERTS='fag:hosted:alerts';
const MAX_ATTEMPTS=5;
// Retry pending/failed alerts. No channel configured = honest no-op,
// pending is never reported as delivered. Attempts are capped so a
// broken channel cannot burn money/retries forever.
module.exports=async(req,res)=>{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return H.send(res,405,{error:'method not allowed'});}
  if(!H.sessionUser(req)&&!H.apiAuthed(req))return H.send(res,401,{error:'login required'});
  const env=H.storeEnv();if(!env)return H.send(res,503,{error:'hosted store not configured'});
  if(!process.env.ALERT_WEBHOOK_URL)
    return H.send(res,200,{retried:0,sent:0,channel_configured:false,note:'no alert channel configured; alerts remain pending'});
  try{
    const rows=(await H.redis(env,['LRANGE',ALERTS,0,499]))||[];
    let retried=0,sent=0,exhausted=0;
    for(let i=0;i<rows.length;i++){
      let a;try{a=JSON.parse(rows[i])}catch{continue}
      if(a.status==='sent')continue;
      if((a.attempts||0)>=MAX_ATTEMPTS){exhausted++;continue;}
      const updated=await deliverAlert(a);retried++;
      if(updated.status==='sent')sent++;
      await H.redis(env,['LSET',ALERTS,i,JSON.stringify(updated)]);
    }
    return H.send(res,200,{retried,sent,exhausted,channel_configured:true});
  }catch{return H.send(res,502,{error:'hosted store unavailable'});}
};
