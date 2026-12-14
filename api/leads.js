'use strict';
const H=require('./_hosted.js');
module.exports=async(req,res)=>{
  if(req.method!=='GET'){res.setHeader('Allow','GET');return H.send(res,405,{error:'method not allowed'});}
  if(!H.sessionUser(req)&&!H.apiAuthed(req))return H.send(res,401,{error:'login required'});
  const env=H.storeEnv();if(!env)return H.send(res,503,{error:'hosted store not configured'});
  try{const rows=(await H.redis(env,['LRANGE','fag:hosted:leads',0,199]))||[];
    const leads=rows.map(r=>{try{return JSON.parse(r)}catch{return null}}).filter(Boolean);
    return H.send(res,200,{leads,total:leads.length,storage:'upstash-redis'});}
  catch{return H.send(res,502,{error:'hosted store unavailable'});}
};
