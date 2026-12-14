import fs from 'node:fs';
import path from 'node:path';
const files={};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
function add(dir){for(const ent of fs.readdirSync(dir,{withFileTypes:true})){const loc=path.join(dir,ent.name);if(ent.isDirectory())add(loc);else files['/'+loc.slice(7)]=[mime[path.extname(loc)]||'application/octet-stream',fs.readFileSync(loc).toString('base64')]}}
add('public');files['/']=files['/index.html'];
const headers=Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json','utf8')).headers[0].headers.map(({key,value})=>[key,value]));
const handler=fs.readFileSync('sites/worker.js','utf8');
const worker=handler+"\nconst assets="+JSON.stringify(files)+";\nconst security="+JSON.stringify(headers)+";\n"+`
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(u.pathname==='/api/workspace'){try{return await handleSiteWorkspace(req,env.DB)}catch{return response({error:'Connected storage is temporarily unavailable. Local scanning still works.'},503)}}
 if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405});
 const asset=assets[u.pathname];
 if(!asset)return new Response('Not found',{status:404});
 return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0)),{headers:{...security,'Content-Type':asset[0],'Cache-Control':'no-cache'}});
}};
`;
fs.mkdirSync('dist/server',{recursive:true});fs.mkdirSync('dist/.openai',{recursive:true});
fs.writeFileSync('dist/server/index.js',worker);
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built worker with '+Object.keys(files).length+' asset paths');
