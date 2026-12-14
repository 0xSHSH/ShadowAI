import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import workspace from './api/workspace.js';
process.env.SHADOWAI_LOCAL='1';
const root=fileURLToPath(new URL('./public/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain; charset=utf-8','.ico':'image/x-icon'};
const config=JSON.parse(await fs.readFile(new URL('./vercel.json',import.meta.url),'utf8'));
const server=http.createServer(async(req,res)=>{
 for(const {key,value} of config.headers[0].headers)res.setHeader(key,value);
 if(req.url==='/api/workspace')return workspace(req,res);
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end()}
 try{
  const rel=new URL(req.url,'http://localhost').pathname;
  const f=path.resolve(root,'.'+(rel==='/'?'/index.html':rel));
  if(!f.startsWith(path.resolve(root)+path.sep))throw Error();
  const data=await fs.readFile(f);
  res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');res.setHeader('Cache-Control','no-cache');res.statusCode=200;res.end(req.method==='HEAD'?undefined:data);
 }catch{res.statusCode=404;res.end('Not found')}
});
server.listen(Number(process.env.PORT||8765),'127.0.0.1',()=>console.log('ShadowAI running at http://127.0.0.1:'+server.address().port));
