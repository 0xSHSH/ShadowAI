import fs from 'node:fs';
import path from 'node:path';
let promise;
export async function getDB(){
 if(!promise)promise=connect().catch(e=>{promise=null;throw e});return promise;
}
async function connect(){
 if(process.env.DATABASE_URL){
   const {neon}=await import('@neondatabase/serverless');
   const sql=neon(process.env.DATABASE_URL);
   return {query:(q,args=[])=>sql.query(q,args),mode:'cloud'};
 }
 if(process.env.SHADOWAI_LOCAL==='1'){
   const {DatabaseSync}=await import('node:sqlite');
   const dest=process.env.SHADOWAI_DB_FILE||path.join(process.cwd(),'.shadowai','workspace.sqlite');
   if(dest!==':memory:')fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
   const db=new DatabaseSync(dest);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
   db.exec(fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
   return {mode:'local',query:async(q,args=[])=>{
     const params=[];const s=q.replace(/\$(\d+)/g,(_,n)=>{params.push(args[Number(n)-1]);return '?'});
     return db.prepare(s).all(...params).map(o=>({...o}));
   }};
 }
 throw new Error('Workspace storage not configured');
}
