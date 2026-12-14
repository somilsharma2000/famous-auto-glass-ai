'use strict';
const H=require('../_hosted.js');
module.exports=async(req,res)=>{
  if(req.method!=='GET')return H.send(res,405,{error:'method not allowed'});
  if(!H.sessionUser(req)&&!H.apiAuthed(req))return H.send(res,401,{error:'login required'});
  const env=H.storeEnv();if(!env)return H.send(res,503,{error:'hosted store not configured'});
  try{const rows=(await H.redis(env,['LRANGE','fag:hosted:alerts',0,499]))||[];
    const a=rows.map(r=>{try{return JSON.parse(r)}catch{return null}}).filter(Boolean);
    const count=s=>a.filter(x=>x.status===s).length;
    return H.send(res,200,{pending:count('pending'),sent:count('sent'),failed:count('failed'),
      channel_configured:!!process.env.ALERT_WEBHOOK_URL,note:'pending is not delivered'});}
  catch{return H.send(res,502,{error:'hosted store unavailable'});}
};
