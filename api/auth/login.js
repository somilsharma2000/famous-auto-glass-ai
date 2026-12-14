'use strict';
const H=require('../_hosted.js');
module.exports=async(req,res)=>{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return H.send(res,405,{error:'method not allowed'});}
  if(!H.loginConfigured())return H.send(res,503,{error:'login not configured'});
  const b=await H.readBody(req)||{};
  const user=H.auth.loadUsers().find(u=>u.username===String(b.username||''));
  if(!user||!H.auth.verifyPassword(String(b.password||''),user.password_hash))return H.send(res,401,{error:'invalid username or password'});
  return H.send(res,200,{session:H.auth.signSession(user,process.env.SESSION_SECRET),role:user.role,username:user.username});
};
