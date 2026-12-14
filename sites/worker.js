// Hosted adapter: identity is supplied by the Sites access boundary. No raw scan data is sent.
const channels=new Set(['sms','email','url','file','voice']);
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
function validate(x){
 const now=Date.now(),t=Date.parse(x?.time);
 if(!x||typeof x.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.id)||!channels.has(x.channel)||!Number.isInteger(x.findings)||x.findings<0||x.findings>50||!Number.isFinite(t)||t>now+60000||t<now-365*86400000)throw Error('Invalid scan summary.');
 for(const [v,whole] of [[x.score,true],[x.modelScore,false]])if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100||(whole&&!Number.isInteger(v))))throw Error('Invalid score.');
 return [x.id,x.channel,x.score,x.modelScore===null?null:Math.round(x.modelScore*10)/10,x.findings,t];
}
export async function handleSiteWorkspace(request,db){
 const uid=request.headers.get('oai-authenticated-user-id');
 if(request.method==='GET'){
  if(!uid)return response({connected:false,mode:'sites',history:[]});
  if(!db)return response({error:'Connected storage is unavailable.'},503);
  const {results}=await db.prepare('SELECT id,channel,score,model_score,findings,scan_time FROM scan_history WHERE user_id=? ORDER BY scan_time DESC LIMIT 250').bind(uid).all();
  return response({connected:true,mode:'sites',history:results.map(x=>({id:x.id,channel:x.channel,score:x.score,modelScore:x.model_score,findings:x.findings,time:new Date(x.scan_time).toISOString()}))});
 }
 if(request.method!=='POST')return response({error:'Method not allowed.'},405);
 if(!uid)return response({error:'Sign in first.'},401);
 if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')return response({error:'Same-origin requests only.'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return response({error:'Use application/json.'},415);
 if(Number(request.headers.get('content-length')||0)>8192)return response({error:'Request too large.'},413);
 let body;
 try{const reader=request.body?.getReader();let size=0;const chunks=[];if(!reader)throw Error();while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return response({error:'Request too large.'},413)}chunks.push(value)}const bytes=new Uint8Array(size);let p=0;for(const chunk of chunks){bytes.set(chunk,p);p+=chunk.length}body=JSON.parse(new TextDecoder().decode(bytes));if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return response({error:'Invalid JSON.'},400)}
 if(!db)return response({error:'Connected storage is unavailable.'},503);
 if(body.action==='save'){
  let vals;try{vals=validate(body.scan)}catch(e){return response({error:e.message},400)}
  await db.batch([db.prepare('INSERT INTO scan_history(user_id,id,channel,score,model_score,findings,scan_time) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,id) DO NOTHING').bind(uid,...vals),db.prepare('DELETE FROM scan_history WHERE user_id=? AND id NOT IN (SELECT id FROM scan_history WHERE user_id=? ORDER BY scan_time DESC,id DESC LIMIT 250)').bind(uid,uid)]);
  return response({saved:true});
 }
 if(body.action==='clear'){await db.prepare('DELETE FROM scan_history WHERE user_id=?').bind(uid).run();return response({cleared:true})}
 return response({error:'Unknown workspace action.'},400);
}
