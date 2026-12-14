import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
for(const f of ['public/index.html','public/styles.css','public/app.js','public/engine.js','public/models.json','api/workspace.js','lib/workspace.js','lib/db.js','lib/schema.sql'])if(!fs.statSync(f).size)throw Error('Missing '+f);
for(const f of ['public/app.js','public/engine.js','api/workspace.js','lib/workspace.js','lib/db.js'])if(spawnSync(process.execPath,['--check',f],{stdio:'inherit'}).status!==0)process.exit(1);
const m=JSON.parse(fs.readFileSync('public/models.json','utf8'));for(const k of ['sms','email'])if(m[k].weights.length!==m[k].dimensions)throw Error('Invalid model');
console.log('Static assets, JavaScript syntax and model dimensions validated.');
