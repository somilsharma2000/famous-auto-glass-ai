'use strict';
const H=require('./_hosted.js');
const {publicLead}=require('./calls.js');
const LEADS='fag:hosted:leads';
const TRANSITIONS={NEW:['CONTACTED','QUOTED','BOOKED','CANCELLED'],
  CONTACTED:['QUOTED','BOOKED','CANCELLED','NEW'],
  QUOTED:['BOOKED','CONTACTED','CANCELLED'],
  BOOKED:['DONE','CANCELLED','QUOTED'],DONE:[],CANCELLED:['NEW']};
async function loadLeads(env){
  const rows=(await H.redis(env,['LRANGE',LEADS,0,499]))||[];
  return rows.map((r,i)=>{try{return{lead:JSON.parse(r),index:i}}catch{return null}}).filter(Boolean);
}
module.exports=async(req,res)=>{
  if(!H.sessionUser(req)&&!H.apiAuthed(req))return H.send(res,401,{error:'login required'});
  const env=H.storeEnv();if(!env)return H.send(res,503,{error:'hosted store not configured'});
  try{
    if(req.method==='GET'){
      let limit=200;try{limit=Math.min(500,Math.max(1,parseInt(new URL(req.url||'/','http://x').searchParams.get('limit')||'200',10)||200));}catch{}
      const all=await loadLeads(env);
      const leads=all.slice(0,limit).map(x=>publicLead(x.lead));
      // Honest counts: stored window is capped at 500, never claim more.
      return H.send(res,200,{leads,total:leads.length,stored_window:all.length,
        capped:all.length>=500,storage:'upstash-redis'});
    }
    if(req.method==='PATCH'){
      const b=await H.readBody(req);if(!b||!b.id)return H.send(res,422,{error:'lead id required'});
      const all=await loadLeads(env);
      const found=all.find(x=>x.lead.id===b.id);
      if(!found)return H.send(res,404,{error:'lead not found'});
      const lead=found.lead;
      if(b.version!==undefined&&b.version!==lead.version)
        return H.send(res,409,{error:'lead changed by someone else; refresh',current_version:lead.version});
      if(b.status!==undefined){
        const next=String(b.status).toUpperCase();
        if(next!==lead.status&&!(TRANSITIONS[lead.status]||[]).includes(next))
          return H.send(res,422,{error:`cannot move ${lead.status} to ${next}`});
        if(next==='QUOTED'){
          const amt=Number(b.quote_amount_cad);
          if(!(amt>0))return H.send(res,422,{error:'human quote amount required to mark QUOTED'});
          lead.quote_amount_cad=amt;lead.quoted_at=new Date().toISOString();
        }
        if(next==='BOOKED'){
          const when=b.booked_at?Date.parse(b.booked_at):NaN;
          if(!when||when<Date.now()-86400000)return H.send(res,422,{error:'valid booked_at required'});
          lead.booked_at=new Date(when).toISOString();
        }
        if(next==='DONE')lead.done_at=new Date().toISOString();
        if(next==='CANCELLED')lead.lost_reason=H.clean(b.lost_reason,200);
        lead.status=next;
      }
      if(b.assigned_to!==undefined)lead.assigned_to=H.clean(b.assigned_to,60);
      if(b.follow_up_at!==undefined)lead.follow_up_at=b.follow_up_at?new Date(Date.parse(b.follow_up_at)).toISOString():null;
      if(b.note!==undefined)lead.note=H.clean(b.note,500);
      lead.version=(lead.version||1)+1;lead.updated_at=new Date().toISOString();
      await H.redis(env,['LSET',LEADS,found.index,JSON.stringify(lead)]);
      return H.send(res,200,{saved:true,lead:publicLead(lead)});
    }
    res.setHeader('Allow','GET, PATCH');return H.send(res,405,{error:'method not allowed'});
  }catch{return H.send(res,502,{error:'hosted store unavailable'});}
};
