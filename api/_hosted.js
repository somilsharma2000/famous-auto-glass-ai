'use strict';
/* Hosted free backend on Vercel serverless + Upstash Redis REST.
 * Reality limits: Redis is the demo/hosted store, NOT Postgres/RLS.
 * No env = honest 503, never fake save/login/alert. */
const crypto = require('node:crypto');
const auth = require('../apps/api/auth.js');
function storeEnv(env=process.env){const url=env.UPSTASH_REDIS_REST_URL||env.KV_REST_API_URL||'';const token=env.UPSTASH_REDIS_REST_TOKEN||env.KV_REST_API_TOKEN||'';return url&&token?{url:url.replace(/\/$/,''),token}:null;}
async function redis(env,cmd){const r=await fetch(env.url,{method:'POST',headers:{Authorization:'Bearer '+env.token,'Content-Type':'application/json'},body:JSON.stringify(cmd)});if(!r.ok)throw new Error('store '+r.status);return (await r.json()).result;}
function send(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(body));}
function readBody(req){if(req.body&&typeof req.body==='object')return Promise.resolve(req.body);return new Promise(resolve=>{let d='';req.on('data',c=>{d+=c;if(d.length>16384)req.destroy();});req.on('end',()=>{try{resolve(JSON.parse(d||'{}'))}catch{resolve(null)}});req.on('error',()=>resolve(null));});}
function clean(v,max){return typeof v==='string'?v.replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,max):'';}
function bearer(req){const h=(req.headers||{}).authorization||'';return h.startsWith('Bearer ')?h.slice(7):'';}
function sessionUser(req,env=process.env){return auth.verifySession(bearer(req),env.SESSION_SECRET||'');}
function apiAuthed(req,env=process.env){const t=env.HOSTED_API_TOKEN||'';const got=bearer(req);return !!(t&&got&&got.length===t.length&&crypto.timingSafeEqual(Buffer.from(got),Buffer.from(t)));}
function loginConfigured(env=process.env){return !!(auth.loadUsers(env).length&&env.SESSION_SECRET);}
module.exports={storeEnv,redis,send,readBody,clean,bearer,sessionUser,apiAuthed,loginConfigured,auth};
