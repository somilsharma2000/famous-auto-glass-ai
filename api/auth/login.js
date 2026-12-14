'use strict';
const H=require('../_hosted.js');
// Per-instance rate limit (serverless: each warm instance counts its own;
// still stops naive password guessing, honest limit in docs).
const failures=new Map();const MAX_FAIL=8,WINDOW_MS=15*60*1000;
function key(req,username){
  const ip=String((req.headers||{})['x-forwarded-for']||'').split(',')[0].trim()||'unknown';
  return ip+'|'+String(username||'').toLowerCase();
}
module.exports=async(req,res)=>{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return H.send(res,405,{error:'method not allowed'});}
  if(!H.loginConfigured())return H.send(res,503,{error:'login not configured'});
  const b=await H.readBody(req)||{};
  const k=key(req,b.username);const now=Date.now();
  const recent=(failures.get(k)||[]).filter(t=>now-t<WINDOW_MS);
  if(recent.length>=MAX_FAIL){failures.set(k,recent);
    return H.send(res,429,{error:'too many failed attempts; try again later'});}
  const user=H.auth.loadUsers().find(u=>u.username===String(b.username||''));
  if(!user||!H.auth.verifyPassword(String(b.password||''),user.password_hash)){
    recent.push(now);failures.set(k,recent);
    return H.send(res,401,{error:'invalid username or password'});}
  failures.delete(k);
  return H.send(res,200,{session:H.auth.signSession(user,process.env.SESSION_SECRET),role:user.role,username:user.username});
};
module.exports._failures=failures;
