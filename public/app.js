import {CHANNELS,LABELS,LEVELS,LIMIT,level,analyzeText,analyzeURL,analyzeFile,analyzeVoice,makeDemoWave,summarize} from './engine.js';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modules={
 sms:{label:'SMS',title:'SMS analysis',icon:'message',color:'violet',desc:'Check a suspicious message or chat.',tag:'Rules + trained model',checks:['Pressure, rewards and credential wording','External links and action requests','Independent SMS model score'],sample:'URGENT: Your account is blocked. Verify your OTP immediately at http://example.test/verify.'},
 email:{label:'Email',title:'Email analysis',icon:'mail',color:'blue',desc:'Inspect the sender, subject and email body.',tag:'Rules + experimental model',checks:['Sender address format','Phishing and social-engineering wording','Experimental email model score'],sample:'Your account has been suspended. Click to verify your password within 2 hours at https://example.test/update.'},
 url:{label:'URL',title:'URL analysis',icon:'link',color:'mint',desc:'Review an address without opening it.',tag:'Offline lexical checks',checks:['HTTP and HTTPS address format','Unusual host or embedded user information','Hostname, encoding and path cues'],sample:'http://192.0.2.1/verify'},
 file:{label:'File',title:'File screening',icon:'file',color:'orange',desc:'Inspect files without executing them.',tag:'Static evidence',checks:['File signatures and extensions','SHA-256 fingerprint','Sample entropy and test marker'],sample:null},
 voice:{label:'Voice',title:'Voice screening',icon:'voice',color:'rose',desc:'Check WAV metadata and pasted transcripts.',tag:'Audio + text screening',checks:['Duration, encoding and recording quality','Waveform and clipping observations','Optional transcript text screening'],sample:null}
};
const state={page:'overview',channel:'sms',models:null,history:[],connected:false,mode:'guest',workspaceAvailable:true,selectedFile:null,lastReport:null,busy:false,motion:true,sessionRevision:0,cloudRows:[]};
let toastId, confirmResolve;
const storage={
 get(k,def){try{let x=localStorage.getItem(k);return x==null?def:JSON.parse(x)}catch{return def}},
 set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
};
function validSummary(x){return x&&CHANNELS.includes(x.channel)&&typeof x.id==='string'&&Number.isFinite(Date.parse(x.time))&&(x.score===null||(typeof x.score==='number'&&Number.isFinite(x.score)&&x.score>=0&&x.score<=100))&&(x.modelScore==null||(typeof x.modelScore==='number'&&Number.isFinite(x.modelScore)&&x.modelScore>=0&&x.modelScore<=100))&&Number.isInteger(x.findings)&&x.findings>=0&&x.findings<=50}
const readGuest=()=>{const rows=storage.get('shadowai-v3-history',[]);return Array.isArray(rows)?rows.filter(validSummary).slice(0,250):[]};
state.history=readGuest();state.motion=storage.get('shadowai-motion',!matchMedia('(prefers-reduced-motion: reduce)').matches)===true;
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastId);toastId=setTimeout(()=>$('toast').hidden=true,4200)}
const icon=n=>'<span class="nav-icon i-'+n+'" aria-hidden="true"></span>';
const chip=s=>'<span class="chip '+level(s)+'">'+esc(LEVELS[level(s)])+'</span>';
function showError(msg){$('form-error').textContent=msg;$('form-error').hidden=!msg}
function showDialogError(msg){$('dialog-error').textContent=msg;$('dialog-error').hidden=!msg}
function modalConfirm(title,message,action='Confirm'){
 $('confirm-title').textContent=title;$('confirm-message').textContent=message;$('accept-confirm').textContent=action;$('confirm-dialog').showModal();
 return new Promise(resolve=>confirmResolve=resolve);
}
function finishConfirm(val){if($('confirm-dialog').open)$('confirm-dialog').close();const fn=confirmResolve;confirmResolve=null;if(fn)fn(val)}
$('cancel-confirm').onclick=()=>finishConfirm(false);$('accept-confirm').onclick=()=>finishConfirm(true);$('confirm-dialog').addEventListener('cancel',()=>finishConfirm(false));
function setMotion(){document.body.classList.toggle('no-motion',!state.motion);$('motion-toggle').checked=state.motion;storage.set('shadowai-motion',state.motion);radarRefresh()}
$('motion-toggle').onchange=()=>{state.motion=$('motion-toggle').checked;setMotion()};
function drawer(open){$('sidebar').classList.toggle('open',open);$('scrim').hidden=!open;$('menu-toggle').setAttribute('aria-expanded',String(open))}
$('menu-toggle').onclick=()=>drawer(!$('sidebar').classList.contains('open'));$('scrim').onclick=()=>drawer(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')drawer(false)});
const pageNames={overview:'Overview',scan:'Scan center',activity:'Activity',models:'Model lab',settings:'Settings'};
function navigate(page,channel=null,write=true){
 if(!Object.hasOwn(pageNames,page))page='overview';
 if(channel&&CHANNELS.includes(channel))chooseChannel(channel);
 state.page=page;
 for(const name of Object.keys(pageNames))$('page-'+name).hidden=name!==page;
 for(const b of document.querySelectorAll('.nav[data-page]')){const active=b.dataset.page===page;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
 $('crumb').textContent=pageNames[page];drawer(false);
 if(write){const hash='#'+page+(page==='scan'?'-'+state.channel:'');if(location.hash!==hash)history.pushState(null,'',hash)}
 window.scrollTo({top:0,behavior:'instant'});
 if(page==='overview')radarRefresh();
 if(page==='activity')renderHistory();if(page==='models')renderModels();
}
function fromHash(){const h=location.hash.slice(1).split('-');navigate(h[0]||'overview',h[1]||null,false)}
window.addEventListener('popstate',fromHash);window.addEventListener('hashchange',fromHash);
document.addEventListener('click',e=>{const b=e.target.closest('[data-page],[data-scan]');if(!b)return;if(b.dataset.scan){navigate('scan',b.dataset.scan);return}if(b.dataset.page)navigate(b.dataset.page)});
function renderModules(){
 $('module-grid').innerHTML=CHANNELS.map(c=>{const m=modules[c];return '<button class="module-card" data-scan="'+c+'"><span class="metric-icon '+m.color+'">'+icon(m.icon)+'</span><strong>'+m.label+'</strong><p>'+m.desc+'</p><small>'+m.tag+'</small></button>'}).join('');
 $('tabs').innerHTML=CHANNELS.map(c=>'<button id="tab-'+c+'" class="scan-tab" role="tab" aria-selected="false" aria-controls="scan-form" data-channel="'+c+'">'+icon(modules[c].icon)+modules[c].label+'</button>').join('');
 for(const b of $('tabs').querySelectorAll('[data-channel]'))b.onclick=()=>{chooseChannel(b.dataset.channel);history.replaceState(null,'','#scan-'+state.channel)};
 $('tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();let i=CHANNELS.indexOf(state.channel);i=e.key==='Home'?0:e.key==='End'?4:(i+(e.key==='ArrowRight'?1:4))%5;chooseChannel(CHANNELS[i]);$('tab-'+CHANNELS[i]).focus();history.replaceState(null,'','#scan-'+state.channel)});
}
function chooseChannel(c){
 if(state.busy||!CHANNELS.includes(c))return;
 state.channel=c;const m=modules[c];state.selectedFile=null;state.lastReport=null;
 $('result-region').replaceChildren();showError('');
 $('composer-icon').className='nav-icon i-'+m.icon;$('composer-title').textContent=m.title;$('composer-description').textContent=m.desc;
 $('email-fields').hidden=c!=='email';$('text-field').hidden=!['sms','email'].includes(c);$('url-field').hidden=c!=='url';$('upload-field').hidden=!['file','voice'].includes(c);$('transcript-field').hidden=c!=='voice';
 $('sample-label').textContent=c==='email'?'Email body':'Message content';$('sample-text').value='';$('sender').value='';$('subject').value='';$('url-input').value='';$('transcript').value='';$('file-input').value='';$('file-input').accept=c==='voice'?'.wav,audio/wav':'';
 $('file-label').textContent=c==='voice'?'Select a PCM WAV recording':'Select a file';$('checks-list').innerHTML=m.checks.map(s=>'<li>'+esc(s)+'</li>').join('');
 for(const tab of $('tabs').querySelectorAll('[data-channel]')){let s=tab.dataset.channel===c;tab.setAttribute('aria-selected',String(s));tab.tabIndex=s?0:-1}
 updateFile();updateCounter();
}
function updateCounter(){$('counter').textContent=$('sample-text').value.length.toLocaleString()+' / 20,000'}
$('sample-text').oninput=updateCounter;
function updateFile(){$('file-name').textContent=state.selectedFile?state.selectedFile.name:'Drop '+(state.channel==='voice'?'a WAV recording':'a file')+' here';$('file-hint').textContent=state.selectedFile?(state.selectedFile.size/1024).toFixed(1)+' KiB · Ready to inspect':'Or choose a file · maximum 10 MiB';$('clear-file').hidden=!state.selectedFile}
function selectFile(f){if(!f)return;if(!f.size||f.size>LIMIT){showError('Choose a non-empty file up to 10 MiB.');state.selectedFile=null;$('file-input').value=''}else{state.selectedFile=f;showError('')}updateFile()}
$('file-input').onchange=()=>selectFile($('file-input').files[0]);$('clear-file').onclick=()=>{state.selectedFile=null;$('file-input').value='';updateFile();showError('')};
const dz=$('dropzone');for(const ev of ['dragenter','dragover'])dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('dragging')});for(const ev of ['dragleave','drop'])dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('dragging')});dz.addEventListener('drop',e=>selectFile(e.dataTransfer.files[0]));
function loadSample(){
 const c=state.channel,m=modules[c];showError('');
 if(c==='sms'){$('sample-text').value=m.sample;updateCounter()}
 else if(c==='email'){$('sender').value='accounts@example.test';$('subject').value='Urgent: Account verification';$('sample-text').value=m.sample;updateCounter()}
 else if(c==='url')$('url-input').value=m.sample;
 else if(c==='file')selectFile(new File(['ShadowAI demonstration — benign text file.'],'sample.txt',{type:'text/plain'}));
 else {selectFile(new File([makeDemoWave()],'sample-tone.wav',{type:'audio/wav'}));$('transcript').value='Urgent: verify your password immediately.'}
}
$('try-sample').onclick=loadSample;$('demo-launch').onclick=()=>{navigate('scan','sms');loadSample();$('sample-text').focus()};
async function api(action,extra={}){
 const r=await fetch('/api/workspace',action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),credentials:'same-origin'}:{credentials:'same-origin',cache:'no-store'});
 let b;try{b=await r.json()}catch{throw Error('Cloud workspace is not available on this host. Local mode still works.')}
 if(!r.ok)throw Error(b.error||'Workspace request failed.');return b;
}
function workspaceLabels(){
 const native=state.mode==='sites';
 $('account-label').textContent=state.connected?(native?'Account':'Workspace'):'Guest';$('side-workspace').textContent=state.connected?(native?'Synced workspace':'Connected workspace'):'Private workspace';
 $('side-mode').textContent=state.connected?(state.mode==='local'?'Local database':'Synced summaries'):'On-device screening';
 $('workspace-message').textContent=state.connected?(native?'Connected to your Site account':state.mode==='local'?'Connected to local database':'Connected to cloud workspace'):'Guest mode · this device only';
 $('storage-message').textContent=state.connected?(state.mode==='local'?'Stored in local database':'Stored in connected workspace'):'Stored on this device';
}
async function refreshWorkspace(show=false){
 const revision=++state.sessionRevision;
 try{const b=await api();if(revision!==state.sessionRevision)return;
 state.workspaceAvailable=true;state.connected=Boolean(b.connected);state.mode=b.mode||'guest';
 state.history=state.connected?(b.history||[]).filter(validSummary).slice(0,250):readGuest();
 }catch(e){if(revision!==state.sessionRevision)return;state.workspaceAvailable=false;if(!state.connected){state.mode='guest';state.history=readGuest()}if(show)toast(e.message)}
 workspaceLabels();renderHistory();
}
async function record(r){
 const row=summarize(r);state.history=[row,...state.history.filter(x=>x.id!==row.id)].slice(0,250);renderHistory();
 if(state.connected){try{await api('save',{scan:row})}catch(e){toast('Scan complete. Cloud save failed; export the result to keep it.');return false}}
 else if(!storage.set('shadowai-v3-history',state.history)){toast('Browser storage is unavailable. Export the current report to keep it.');return false}
 return true;
}
$('scan-form').addEventListener('submit',async e=>{
 e.preventDefault();if(state.busy)return;state.busy=true;showError('');$('result-region').replaceChildren();state.lastReport=null;
 const b=$('analyze-button'),c=state.channel;b.disabled=true;b.innerHTML='<span class="loading"></span>Analyzing…';
 for(const t of $('tabs').querySelectorAll('button'))t.disabled=true;
 try{
  await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,90)));
  let r;
  if(c==='sms'||c==='email'){if(!state.models)throw Error('Text models are unavailable. Reload this page and try again.');r=analyzeText(c,{text:$('sample-text').value,sender:$('sender').value,subject:$('subject').value},state.models)}
  else if(c==='url')r=analyzeURL($('url-input').value);
  else{if(!state.selectedFile)throw Error('Choose a file or load a sample first.');const data=await state.selectedFile.arrayBuffer();r=c==='file'?await analyzeFile(state.selectedFile.name,data):analyzeVoice(data,$('transcript').value,state.models)}
  state.lastReport={...r,time:new Date().toISOString()};renderReport(state.lastReport);
  if(state.page==='scan')$('result-region').scrollIntoView({behavior:state.motion?'smooth':'instant',block:'start'});
  await record(r);
 }catch(err){showError(err.message||'Unable to analyze this input.')}finally{state.busy=false;b.disabled=false;b.innerHTML=icon('scan')+'Analyze now';for(const t of $('tabs').querySelectorAll('button'))t.disabled=false}
});
function drawGauge(canvas,score){
 const dpr=Math.min(devicePixelRatio||1,2),rect=canvas.getBoundingClientRect(),size=Math.max(rect.width,130);canvas.width=Math.round(size*dpr);canvas.height=Math.round(size*dpr);const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);let mid=size/2;
 ctx.lineWidth=8;ctx.lineCap='round';ctx.beginPath();ctx.arc(mid,mid,mid-8,0,Math.PI*2);ctx.strokeStyle='#303146';ctx.stroke();
 if(score!=null){ctx.beginPath();ctx.arc(mid,mid,mid-8,-Math.PI/2,-Math.PI/2+Math.PI*2*score/100);ctx.strokeStyle=score>=60?'#ff8998':score>=30?'#f6bd77':'#5ee6b1';ctx.stroke()}
}
function drawWave(canvas,values){
 const dpr=Math.min(devicePixelRatio||1,2),rect=canvas.getBoundingClientRect(),w=Math.max(120,rect.width),h=65;canvas.width=w*dpr;canvas.height=h*dpr;const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);let gap=w/values.length;
 ctx.fillStyle='#a48cff';for(let i=0;i<values.length;i++){let v=Math.max(2,Math.min(28,values[i]*28));ctx.fillRect(i*gap+gap*.15,h/2-v,gap*.65,v*2)}
}
function renderReport(r){
 const det=Object.entries(r.details).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('');
 let findings=r.findings.map(f=>'<div class="finding"><span class="metric-icon '+(f.points?'orange':'blue')+'">'+icon(f.points?'alert':'scan')+'</span><div><strong>'+esc(f.title)+'</strong><p>'+esc(f.detail)+'</p></div><span class="points">'+(f.points?'+'+f.points:'Note')+'</span></div>').join('');
 if(!findings)findings='<div class="no-finding">No configured indicators were triggered. This is not a safety verdict.</div>';
 $('result-region').innerHTML='<article class="panel report" id="report"><div class="report-head"><div><h2>'+esc(modules[r.channel].title)+' result</h2><p>Analysis completed on your device</p></div><button id="report-export" class="button secondary">'+icon('download')+'Export report</button></div><div class="report-grid"><div class="score-card"><div class="gauge"><canvas id="gauge" aria-hidden="true"></canvas><div class="gauge-label"><strong>'+(r.score??'—')+'</strong><small>'+(r.score==null?'Not scored':'/ 100')+'</small></div></div>'+chip(r.score)+'<p>Rule evidence score. It is not a fraud probability.</p>'+(r.model?'<div class="model-score"><span class="small muted">'+esc(r.model.model)+'</span><strong>'+r.model.score.toFixed(1)+' / 100</strong><p>Independent, uncalibrated model output · '+r.model.matched+' matched features</p></div>':'<div class="model-score"><p>No trained model was applied for this input.</p></div>')+'</div><div class="report-detail"><h3>Evidence · '+r.findings.length+' findings</h3>'+findings+'<h3>Scan details</h3>'+(r.wave?'<canvas id="wave" class="wave-canvas" role="img" aria-label="Sampled WAV amplitude waveform"></canvas>':'')+'<dl class="details-list">'+det+'</dl></div></div><div class="report-notice">'+esc(r.notice)+'</div><div class="report-actions"><h3>Recommended next steps</h3><ul>'+r.advice.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div></article>';
 requestAnimationFrame(()=>{if($('gauge'))drawGauge($('gauge'),r.score);if(r.wave&&$('wave'))drawWave($('wave'),r.wave)});
 $('report-export').onclick=()=>download('shadowai-'+r.channel+'-report.json',JSON.stringify(r,null,2),'application/json');
}
function download(name,body,mime='text/plain'){const u=URL.createObjectURL(new Blob([body],{type:mime}));let a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function exportHistory(){if(!state.history.length)return toast('No scan history to export yet.');const csv='time,channel,rule_score,model_score,findings\n'+state.history.map(x=>[new Date(x.time).toISOString(),x.channel,x.score??'',x.modelScore??'',x.findings].join(',')).join('\n');download('shadowai-history.csv',csv,'text/csv');toast('History exported.')}
$('export-history').onclick=exportHistory;$('settings-export').onclick=exportHistory;
function empty(title,desc,button=true){return '<div class="empty-state"><span class="metric-icon violet">'+icon('history')+'</span><strong>'+esc(title)+'</strong><p>'+esc(desc)+'</p>'+(button?'<button class="button secondary" data-scan="sms">Start a scan</button>':'')+'</div>'}
function table(rows){if(!rows.length)return empty('No scans yet','Start analyzing a sample. The summary will appear here.');return '<div class="table-scroll"><table><thead><tr><th>Channel</th><th>Result</th><th>Rule score</th><th>Model score</th><th>Findings</th><th>Time</th></tr></thead><tbody>'+rows.map(x=>'<tr><td><span class="table-type">'+icon(modules[x.channel].icon)+LABELS[x.channel]+'</span></td><td>'+chip(x.score)+'</td><td class="table-score">'+(x.score??'—')+'</td><td>'+(x.modelScore==null?'—':x.modelScore.toFixed(1))+'</td><td>'+x.findings+'</td><td>'+esc(new Date(x.time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))+'</td></tr>').join('')+'</tbody></table></div>'}
function renderHistory(){
 const h=state.history;
 $('metric-total').textContent=h.length;$('metric-high').textContent=h.filter(x=>level(x.score)==='high').length;$('nav-count').textContent=h.length;$('recent-activity').innerHTML=table(h.slice(0,4));
 const cf=$('channel-filter').value,rf=$('risk-filter').value,rows=h.filter(x=>(cf==='all'||cf===x.channel)&&(rf==='all'||rf===level(x.score)));$('activity-table').innerHTML=rows.length||!h.length?table(rows):empty('No matching scans','Try another channel or result filter.',false);$('activity-count').textContent=rows.length+' of '+h.length+' scans';
}
$('channel-filter').onchange=renderHistory;$('risk-filter').onchange=renderHistory;
function modelCard(key){
 const m=state.models[key],t=m.metrics,isSMS=key==='sms';
 const stat=(label,n)=>'<div class="model-stat"><span>'+label+'</span><strong>'+ (n*100).toFixed(2)+'%</strong></div>';
 return '<article class="panel model-card"><div class="panel-head"><span class="metric-icon '+(isSMS?'violet':'blue')+'">'+icon(modules[key].icon)+'</span><div><h2>'+LABELS[key]+' classifier</h2><p>Feature-hashed logistic regression</p></div><span class="chip '+(isSMS?'green':'review')+'">'+(isSMS?'Internal test':'Exploratory')+'</span></div><p class="small muted">'+t.training.toLocaleString()+' training / '+t.test.toLocaleString()+' holdout examples</p><div class="model-stats">'+stat('Accuracy',t.accuracy)+stat('Precision',t.precision)+stat('Recall',t.recall)+stat('F1',t.f1)+'</div><h3>Confusion matrix</h3><table class="confusion"><thead><tr><th>Actual / predicted</th><th>Negative</th><th>Positive</th></tr></thead><tbody><tr><td>Negative</td><td class="correct">'+t.matrix[0][0]+'</td><td class="wrong">'+t.matrix[0][1]+'</td></tr><tr><td>Positive</td><td class="wrong">'+t.matrix[1][0]+'</td><td class="correct">'+t.matrix[1][1]+'</td></tr></tbody></table><p class="model-note">'+esc(m.data_note)+'</p></article>';
}
function renderModels(){
 if(!state.models){$('model-content').innerHTML='<div class="panel empty-state"><strong>Model metrics unavailable</strong><p>Reload the page to load the model data.</p></div>';return}
 $('model-content').innerHTML='<div class="model-grid">'+modelCard('sms')+modelCard('email')+'</div><article class="panel coverage"><h2>Detector coverage</h2><p>Results use distinct evidence methods. A successful software test does not establish detection accuracy.</p><div class="table-scroll"><table><thead><tr><th>Channel</th><th>Available checks</th><th>Not established</th></tr></thead><tbody><tr><td>SMS</td><td>Rules + separate trained model</td><td>Independent real-world benchmark</td></tr><tr><td>Email</td><td>Rules + small separate model</td><td>Generalization · sender authentication</td></tr><tr><td>URL</td><td>Local lexical indicators</td><td>Live reputation · redirects · page content</td></tr><tr><td>File</td><td>Static bytes · digest · entropy</td><td>Antivirus · dynamic malware classification</td></tr><tr><td>Voice</td><td>PCM WAV metadata · quality · transcript</td><td>Deepfake detection · automatic transcription</td></tr></tbody></table></div></article>';
}
$('export-models').onclick=()=>{if(!state.models)return toast('Models not loaded.');const out={version:state.models.version};for(const k of ['sms','email'])out[k]={metrics:state.models[k].metrics,data_note:state.models[k].data_note};download('shadowai-model-metrics.json',JSON.stringify(out,null,2),'application/json')};
$('clear-history').onclick=async()=>{if(!await modalConfirm('Clear scan history?','This permanently deletes all summaries from the current workspace.','Clear history'))return;try{if(state.connected)await api('clear');else storage.set('shadowai-v3-history',[]);state.history=[];renderHistory();toast('History cleared.')}catch(e){toast(e.message)}};
function openWorkspace(){showDialogError('');renderWorkspaceDialog();if(!$('workspace-dialog').open)$('workspace-dialog').showModal()}
$('account-button').onclick=openWorkspace;$('settings-account').onclick=openWorkspace;$('close-dialog').onclick=()=>$('workspace-dialog').close();
function renderWorkspaceDialog(){
 const el=$('dialog-content');
 if(state.connected){
  el.innerHTML='<div class="dialog-options"><span class="chip green"><span class="dot"></span> Connected · '+esc(state.mode==='sites'?'Site account':state.mode==='local'?'local database':'cloud database')+'</span><p>Only the scan summaries are synchronized. Original content stays on your device.</p>'+(state.mode==='sites'?'<button id="sync-history" class="button secondary">Refresh history</button>':'<button id="sync-history" class="button secondary">Refresh history</button><button id="signout" class="button secondary">Sign out</button><button id="delete-workspace" class="button danger">Delete workspace</button>')+'</div>';
  $('sync-history').onclick=async()=>{await refreshWorkspace(true);toast('Workspace refreshed.')};
  if($('signout'))$('signout').onclick=async()=>{try{await api('logout');state.connected=false;await refreshWorkspace();renderWorkspaceDialog();toast('Signed out.')}catch(e){showDialogError(e.message)}};
  if($('delete-workspace'))$('delete-workspace').onclick=async()=>{if(!await modalConfirm('Delete workspace?','This permanently deletes its access key, sessions and all synchronized history.','Delete workspace'))return;try{await api('delete');state.connected=false;await refreshWorkspace();renderWorkspaceDialog();toast('Workspace deleted.')}catch(e){showDialogError(e.message)}};
  return;
 }
 if(!state.workspaceAvailable){el.innerHTML='<div class="dialog-options"><p>Connected storage is unavailable on this host right now. You can continue privately as a guest and export summaries any time.</p><button id="retry-workspace" class="button secondary">Retry connection</button></div>';$('retry-workspace').onclick=async()=>{await refreshWorkspace(true);renderWorkspaceDialog()};return}
 if(state.mode==='sites'){el.innerHTML='<p>Sign in to your account to use persistent history.</p><a class="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Sign in</a>';return}
 el.innerHTML='<div class="dialog-options"><p>Create a private workspace without sharing an email address. Save its recovery key somewhere secure; anyone with the key can access its scan summaries.</p><button id="create-workspace" class="button primary">Create workspace</button><div class="dialog-separator"></div><form id="restore-form"><div class="field-group"><label for="recovery-input">Already have an access key?</label><input id="recovery-input" autocomplete="off" spellcheck="false" maxlength="48" type="password" placeholder="shdw_…"></div><button class="button secondary" type="submit">Open workspace</button></form><p class="dialog-hint">Guest history remains separate and is not automatically uploaded.</p></div>';
 $('create-workspace').onclick=async()=>{
  const b=$('create-workspace');b.disabled=true;showDialogError('');
  try{const r=await api('create');await refreshWorkspace();el.innerHTML='<div class="dialog-options"><span class="chip green"><span class="dot"></span> Workspace created</span><p><strong>Save your recovery key now.</strong> This key is shown once. It cannot be recovered if lost.</p><div class="keybox" id="key-value"></div><div class="button-row"><button id="copy-key" class="button secondary">Copy key</button><button id="save-key" class="button secondary">Download key</button></div><button id="key-done" class="button primary">I saved my key</button></div>';
  $('key-value').textContent=r.recoveryKey;$('copy-key').onclick=async()=>{try{await navigator.clipboard.writeText(r.recoveryKey);toast('Recovery key copied.')}catch{toast('Select the key and copy it manually.')}};$('save-key').onclick=()=>download('shadowai-recovery-key.txt',r.recoveryKey+'\nKeep this key private.');$('key-done').onclick=()=>{el.replaceChildren();$('workspace-dialog').close()};
  }catch(e){showDialogError(e.message);b.disabled=false}
 };
 $('restore-form').onsubmit=async e=>{e.preventDefault();showDialogError('');const b=$('restore-form').querySelector('button');b.disabled=true;try{await api('restore',{key:$('recovery-input').value.trim()});await refreshWorkspace();renderWorkspaceDialog();toast('Workspace connected.')}catch(err){showDialogError(err.message);b.disabled=false}};
}
$('workspace-dialog').addEventListener('close',()=>{$('dialog-content').replaceChildren();showDialogError('')});
let radarFrame=0,radarRect={w:0,h:0},radarStart=performance.now();
const radar=$('radar');
function radarDraw(now){
 if(!radarRect.w||!radarRect.h)return;
 const {w,h}=radarRect,ctx=radar.getContext('2d'),cx=w*.52,cy=h*.49,R=Math.min(w*.34,h*.42),t=state.motion?(now-radarStart)/1000:2.4;
 ctx.clearRect(0,0,w,h);
 const glow=ctx.createRadialGradient(cx,cy,R*.08,cx,cy,R*1.55);glow.addColorStop(0,'rgba(156,125,255,.26)');glow.addColorStop(.6,'rgba(118,88,231,.15)');glow.addColorStop(1,'rgba(118,88,231,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
 const polar=(a,r)=>[cx+Math.cos(a)*r,cy+Math.sin(a)*r];
 for(let i=1;i<=4;i++){ctx.beginPath();ctx.arc(cx,cy,R*i/4,0,Math.PI*2);ctx.strokeStyle=i===4?'rgba(176,153,255,.42)':'rgba(166,149,231,.22)';ctx.lineWidth=i===4?1.3:1;ctx.stroke()}
 ctx.save();ctx.translate(cx,cy);ctx.rotate(-Math.PI/4);ctx.strokeStyle='rgba(173,152,239,.22)';ctx.lineWidth=1;ctx.strokeRect(-R*.71,-R*.71,R*1.42,R*1.42);ctx.restore();
 for(let a=0;a<Math.PI*2-.001;a+=Math.PI/6){let p=polar(a,R*1.02),q=polar(a,R*1.11);ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.strokeStyle='rgba(201,187,255,.44)';ctx.stroke()}
 const a=t*.68;for(let i=0;i<28;i++){const angle=a-i*.062;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,R,angle-.07,angle);ctx.closePath();ctx.fillStyle='rgba(178,151,255,'+(0.12*(1-i/28))+')';ctx.fill()}
 ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(...polar(a,R));ctx.strokeStyle='rgba(194,172,255,.85)';ctx.lineWidth=1.3;ctx.stroke();
 [[.32,1.9],[.72,3.9],[.88,5.1],[.53,.4],[.98,2.7]].forEach(([r,angle],i)=>{let p=polar(angle,R*r),alpha=.65+.22*Math.sin(t*1.9+i);ctx.beginPath();ctx.arc(...p,3.3,0,Math.PI*2);ctx.fillStyle='rgba(89,233,181,'+alpha+')';ctx.shadowColor='#5ee6b1';ctx.shadowBlur=13;ctx.fill();ctx.shadowBlur=0;ctx.beginPath();ctx.arc(...p,8,0,Math.PI*2);ctx.strokeStyle='rgba(89,233,181,.25)';ctx.stroke()});
 const k=R*.42;ctx.save();ctx.translate(cx,cy);ctx.shadowColor='#a58cff';ctx.shadowBlur=28;ctx.fillStyle='#20183b';ctx.strokeStyle='#bba7ff';ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(0,-k);ctx.lineTo(k*.92,-k*.45);ctx.lineTo(k*.75,k*.38);ctx.lineTo(0,k);ctx.lineTo(-k*.75,k*.38);ctx.lineTo(-k*.92,-k*.45);ctx.closePath();ctx.fill();ctx.stroke();ctx.shadowBlur=0;const gg=ctx.createLinearGradient(-k,-k,k,k);gg.addColorStop(0,'#e7daff');gg.addColorStop(1,'#8063ef');ctx.fillStyle=gg;ctx.beginPath();ctx.moveTo(0,-k*.62);ctx.lineTo(k*.68,-k*.21);ctx.lineTo(k*.25,k*.03);ctx.lineTo(k*.25,k*.35);ctx.lineTo(0,k*.64);ctx.lineTo(-k*.25,k*.35);ctx.lineTo(-k*.25,k*.03);ctx.lineTo(-k*.68,-k*.21);ctx.closePath();ctx.fill();ctx.restore();
 if(state.motion&&state.page==='overview'&&!document.hidden)radarFrame=requestAnimationFrame(radarDraw);
}
function radarRefresh(){cancelAnimationFrame(radarFrame);radarFrame=0;if(state.page!=='overview'||document.hidden)return;const rect=radar.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);radarRect={w:rect.width,h:rect.height};if(!rect.width||!rect.height)return;radar.width=rect.width*dpr;radar.height=rect.height*dpr;radar.getContext('2d').setTransform(dpr,0,0,dpr,0,0);radarFrame=requestAnimationFrame(radarDraw)}
new ResizeObserver(radarRefresh).observe(radar);document.addEventListener('visibilitychange',radarRefresh);
window.addEventListener('resize',()=>{if($('gauge'))drawGauge($('gauge'),state.lastReport?.score??null);if($('wave')&&state.lastReport?.wave)drawWave($('wave'),state.lastReport.wave)});
renderModules();chooseChannel('sms');fromHash();renderHistory();setMotion();workspaceLabels();
(async()=>{
 try{const r=await fetch('/models.json',{cache:'force-cache'});if(!r.ok)throw Error();const data=await r.json();for(const k of ['sms','email'])if(!data[k]||data[k].weights.length!==data[k].dimensions)throw Error();state.models=data;$('engine-status').textContent='Local engine ready';$('metric-accuracy').textContent=(data.sms.metrics.accuracy*100).toFixed(2)+'%';renderModels()}catch{ $('engine-status').textContent='Models unavailable';$('engine-dot').classList.add('warning');renderModels()}
 await refreshWorkspace();
})();
