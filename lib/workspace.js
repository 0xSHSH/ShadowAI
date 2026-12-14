import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
const TTL=7*24*60*60*1000;
const MAX_HISTORY=250;
const channelNames=new Set(['sms','email','url','file','voice']);
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const sessionRE=/^[A-Za-z0-9_-]{43}$/;
export const cookieName=()=>process.env.SHADOWAI_LOCAL==='1'?'shadowai_local':'__Host-shadowai';
export function readCookie(header=''){const c=String(header).split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName()+'='));const s=c?.slice(cookieName().length+1)||'';return sessionRE.test(s)?s:null}
export function sessionCookie(value,clear=false){
 const sec=process.env.SHADOWAI_LOCAL==='1'?'':'; Secure';
 return cookieName()+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(clear?0:TTL/1000)+sec;
}
export function validOrigin(req){
 const host=req.headers.host;
 if(typeof host!=='string'||!host)return false;
 const origin=req.headers.origin,local=process.env.SHADOWAI_LOCAL==='1';
 if(req.headers['sec-fetch-site']==='cross-site')return false;
 return origin===(local?'http://':'https://')+host;
}
export function normalizeScan(x,now=Date.now()){
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid scan summary.');
 if(typeof x.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.id))throw Error('Invalid scan ID.');
 if(!channelNames.has(x.channel))throw Error('Invalid channel.');
 function score(v,whole){if(v===null)return null;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100||(whole&&!Number.isInteger(v)))throw Error('Invalid score.');return Math.round(v*10)/10;}
 if(!Number.isInteger(x.findings)||x.findings<0||x.findings>50)throw Error('Invalid finding count.');
 const t=Date.parse(x.time);if(!Number.isFinite(t)||t>now+60000||t<now-365*86400000)throw Error('Invalid scan time.');
 return {id:x.id,channel:x.channel,score:score(x.score,true),modelScore:score(x.modelScore,false),findings:x.findings,time:new Date(t).toISOString(),epoch:t};
}
async function newSession(db,id,now){
 const s=token();await db.query('INSERT INTO sessions(token_hash,workspace_id,expires_at) VALUES($1,$2,$3)',[hash(s),id,now+TTL]);return s;
}
async function workspace(db,s,now){
 if(!s)return null;const a=await db.query('SELECT workspace_id FROM sessions WHERE token_hash=$1 AND expires_at>$2',[hash(s),now]);return a[0]?.workspace_id??null;
}
async function rate(db,identity,group,now,limit){
 const span=group==='auth'?15*60000:60000,bucket=Math.floor(now/span);
 const salt=process.env.RATE_SECRET||(process.env.SHADOWAI_LOCAL==='1'?'local-testing-only':null);
 if(!salt)throw Error('Rate limiting unavailable');
 const key=createHmac('sha256',salt).update(group+'|'+identity+'|'+bucket).digest('hex');
 const r=await db.query('INSERT INTO rate_limits(key,hits,expires_at) VALUES($1,1,$2) ON CONFLICT(key) DO UPDATE SET hits=rate_limits.hits+1 RETURNING hits',[key,(bucket+2)*span]);
 if(Math.random()<0.05){await db.query('DELETE FROM rate_limits WHERE expires_at<$1',[now]);await db.query('DELETE FROM sessions WHERE expires_at<$1',[now]);}
 return Number(r[0].hits)<=limit;
}
const rowsToScans=rows=>rows.map(x=>({id:x.id,channel:x.channel,score:x.score===null?null:Number(x.score),modelScore:x.model_score===null?null:Number(x.model_score),findings:Number(x.findings),time:new Date(Number(x.scan_time)).toISOString()}));
export async function handleWorkspace(db,request){
 const {method,body,session,identity}=request,now=Date.now();
 const respond=(status,data,sessionValue)=>({status,data,sessionValue});
 const id=await workspace(db,session,now);
 if(method==='GET'){
  if(!id)return respond(200,{connected:false,mode:db.mode,history:[]});
  const rows=await db.query('SELECT id,channel,score,model_score,findings,scan_time FROM scans WHERE workspace_id=$1 ORDER BY scan_time DESC LIMIT 250',[id]);
  return respond(200,{connected:true,mode:db.mode,history:rowsToScans(rows)});
 }
 if(method!=='POST')return respond(405,{error:'Method not allowed.'});
 const action=body?.action;
 if(action==='create'||action==='restore'){
  if(!await rate(db,identity,'auth',now,12))return respond(429,{error:'Too many access attempts. Try again later.'});
  if(action==='create'){
   if(id)return respond(409,{error:'Sign out before creating another workspace.'});
   const key='shdw_'+token(),wid=randomUUID();
   await db.query('INSERT INTO workspaces(id,key_hash,created_at) VALUES($1,$2,$3)',[wid,hash(key),now]);
   const s=await newSession(db,wid,now);
   return respond(201,{connected:true,recoveryKey:key,mode:db.mode},s);
  }
  if(id)return respond(409,{error:'Sign out before opening another workspace.'});
  const key=body.key;
  if(typeof key!=='string'||!/^shdw_[A-Za-z0-9_-]{43}$/.test(key))return respond(401,{error:'Invalid workspace key.'});
  const w=await db.query('SELECT id FROM workspaces WHERE key_hash=$1',[hash(key)]);
  if(!w.length)return respond(401,{error:'Invalid workspace key.'});
  return respond(200,{connected:true,mode:db.mode},await newSession(db,w[0].id,now));
 }
 if(action==='logout'){
  if(session)await db.query('DELETE FROM sessions WHERE token_hash=$1',[hash(session)]);
  return respond(200,{connected:false},'');
 }
 if(!id)return respond(401,{error:'Connect your workspace first.'});
 if(!await rate(db,id,'workspace',now,90))return respond(429,{error:'Too many requests. Try again in a minute.'});
 if(action==='save'){
  let s;try{s=normalizeScan(body.scan,now)}catch(e){return respond(400,{error:e.message})}
  await db.query('INSERT INTO scans(workspace_id,id,channel,score,model_score,findings,scan_time) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(workspace_id,id) DO NOTHING',[id,s.id,s.channel,s.score,s.modelScore,s.findings,s.epoch]);
  await db.query('DELETE FROM scans WHERE workspace_id=$1 AND id NOT IN(SELECT id FROM scans WHERE workspace_id=$1 ORDER BY scan_time DESC,id DESC LIMIT '+MAX_HISTORY+')',[id]);
  return respond(200,{saved:true});
 }
 if(action==='clear'){await db.query('DELETE FROM scans WHERE workspace_id=$1',[id]);return respond(200,{cleared:true})}
 if(action==='delete'){await db.query('DELETE FROM workspaces WHERE id=$1',[id]);return respond(200,{deleted:true},'')}
 return respond(400,{error:'Unknown workspace action.'});
}
