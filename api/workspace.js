import {getDB} from '../lib/db.js';
import {readCookie,sessionCookie,validOrigin,handleWorkspace} from '../lib/workspace.js';
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store, private');
 res.setHeader('X-Content-Type-Options','nosniff');
 const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data))};
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return send(405,{error:'Method not allowed.'})}
 let body={};
 if(req.method==='POST'){
  if(!validOrigin(req))return send(403,{error:'Same-origin requests only.'});
  if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))return send(415,{error:'Use application/json.'});
  if(Number(req.headers['content-length']||0)>8192)return send(413,{error:'Request too large.'});
  try{
   if(req.body!==undefined){body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(JSON.stringify(body).length>8192)return send(413,{error:'Request too large.'});}
   else{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)return send(413,{error:'Request too large.'})}body=JSON.parse(raw);}
   if(!body||typeof body!=='object'||Array.isArray(body))throw Error();
  }catch{return send(400,{error:'Invalid JSON.'})}
 }
 try{
  const db=await getDB();
  const identity=process.env.SHADOWAI_LOCAL==='1'?(req.socket?.remoteAddress||'local'):String(req.headers['x-vercel-forwarded-for']||'unknown').split(',')[0].slice(0,100);
  const r=await handleWorkspace(db,{method:req.method,body,session:readCookie(req.headers.cookie),identity});
  if(r.sessionValue!==undefined)res.setHeader('Set-Cookie',sessionCookie(r.sessionValue,r.sessionValue===''));
  return send(r.status,r.data);
 }catch(e){
  // Avoid logging raw requests, credentials, connection strings or SQL arguments.
  console.error('Workspace service error',e?.code||e?.name||'error');
  return send(503,{error:'Workspace storage is temporarily unavailable. Local scanning still works.'});
 }
}
