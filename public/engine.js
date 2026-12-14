/* ShadowAI browser-local defensive screening. No network I/O. */
export const LIMIT=10*1024*1024;
export const CHANNELS=['sms','email','url','file','voice'];
export const LABELS={sms:'SMS',email:'Email',url:'URL',file:'File',voice:'Voice'};
export const LEVELS={high:'High indicators',review:'Needs review',low:'Few indicators',none:'Not scored'};
const disclaimer='Screening is advisory. Few indicators do not prove that content is safe.';
export const level=s=>s==null?'none':s>=60?'high':s>=30?'review':'low';
export const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/https?:\/\/[^\s]+|www\.[^\s]+/gu,' urltoken ').replace(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/gu,' emailtoken ').replace(/[0-9]+/g,' numtoken ');
export function buckets(text,n=8192){
 const words=(normalize(text).match(/[\p{L}\p{N}]+/gu)||[]).slice(0,2000);
 const fs=new Set(words.map(w=>'w:'+w));
 for(let i=1;i<words.length;i++)fs.add('b:'+words[i-1]+' '+words[i]);
 return [...new Set([...fs].map(s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.codePointAt(0),16777619)>>>0;return h%n;}))].sort((a,b)=>a-b);
}
export function prediction(text,model,kind){
 if(!model||!Array.isArray(model.weights)||model.weights.length!==model.dimensions)return null;
 let z=model.intercept,matched=0;
 for(const i of buckets(text,model.dimensions)){const w=model.weights[i];z+=w;if(w)matched++}
 return {score:Math.round(1000/(1+Math.exp(-Math.max(-60,Math.min(60,z)))))/10,model:kind,matched,calibrated:false};
}
const textRules=[
 [/\b(urgent|immediately|act now|within \d+ (?:hours?|minutes?))\b/i,20,'pressure','Urgency or time pressure','Unexpected pressure is a common social-engineering cue.'],
 [/\b(otp|pin|password|verification code|bank details|aadhaar|cvv|recovery phrase)\b/i,30,'credential','Sensitive information mentioned','Credential terms require context; a legitimate security warning may mention them too.'],
 [/\b(suspended|blocked|locked|account closure|kyc expiry|terminate[d]?)\b/i,20,'account','Account access threat','Verify account status through an official channel.'],
 [/\b(winner|lottery|prize|guaranteed returns|processing fee|investment return)\b/i,25,'reward','Reward or fee language','Inspect unsolicited rewards and requests for payment.'],
 [/\b(verify|click|confirm|update|login|sign in|send|share)\b/i,10,'action','Requested action','Check the sender independently before acting.'],
 [/https?:\/\/\S+|www\.\S+/i,10,'link','External link present','Check the address without opening it.'],
 [/\b(gift cards?|wire transfer|crypto wallet|remote access|anydesk|teamviewer)\b/i,25,'payment','Unusual payment or access request','Confirm the request through a trusted contact.'],
 [/\b(never|do not|don't)\s+(?:ever\s+)?(?:share|send|disclose|reveal)\b/i,0,'warning','Safety warning wording','This context may explain why a credential term appears.']
];
const mk=(id,title,points,detail)=>({id,title,points,detail});
function textEvidence(text){return textRules.filter(([re])=>re.test(text)).map(([,pts,id,title,detail])=>mk(id,title,pts,detail))}
function result(channel,findings,details,model=null,opts={}){
 const score=opts.unscored?null:Math.min(100,findings.reduce((a,b)=>a+b.points,0));
 return {channel,score,level:level(score),findings,details,model,notice:opts.notice||disclaimer,advice:opts.advice||['Verify through an independent, trusted source.','Do not disclose passwords, verification codes or payment information.'],wave:opts.wave||null};
}
const cleanText=(x,name,max=20000)=>{if(typeof x!=='string'||!x.trim())throw Error('Enter '+name+' to analyze.');if(x.length>max)throw Error(name+' must be at most '+max.toLocaleString()+' characters.');return x.trim()};
export function analyzeText(channel,input,models){
 if(!['sms','email'].includes(channel))throw Error('Unsupported text channel.');
 const body=cleanText(input.text,channel==='sms'?'a message':'an email body'),subject=String(input.subject||'').trim().slice(0,1000),sender=String(input.sender||'').trim().slice(0,320);
 const full=channel==='email'?subject+' '+body:body;
 const findings=textEvidence(full);
 if(channel==='email'&&sender&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender))findings.push(mk('sender','Sender format needs review',15,'This checks the supplied address format, not sender identity or mail authentication.'));
 const model=prediction(full,models?.[channel],channel==='email'?'Email model · experimental':'SMS logistic regression');
 return result(channel,findings,{Characters:body.length,Links:(full.match(/https?:\/\/\S+|www\.\S+/g)||[]).length,Analysis:channel==='email'?'Pasted content only':'Message text'},model,{notice:disclaimer+(channel==='email'?' The email model was evaluated on just 10 held-out examples; sender authenticity is not verified.':' The model score is not a calibrated fraud probability.')});
}
export function analyzeURL(input){
 const raw=cleanText(input,'a URL',2048);
 if(/[\s\\\u0000-\u001f\u007f]/u.test(raw))throw Error('Enter a complete URL without whitespace or control characters.');
 if(!/^https?:\/\//i.test(raw))throw Error('Use a complete http:// or https:// URL.');
 let u;try{u=new URL(raw)}catch{throw Error('Invalid URL. Check the format and try again.')}
 if(!['http:','https:'].includes(u.protocol)||!u.hostname)throw Error('Only HTTP and HTTPS addresses are supported.');
 const f=[],host=u.hostname;
 if(u.protocol==='http:')f.push(mk('http','Unencrypted HTTP',15,'HTTPS protects transport but does not establish legitimacy.'));
 if(/^\d+\.\d+\.\d+\.\d+$/.test(host)||host.startsWith('['))f.push(mk('ip','Numeric IP address',25,'A raw network address is unusual in many consumer messages.'));
 if(u.username||u.password)f.push(mk('userinfo','Embedded user information',25,'The text before @ may obscure the actual destination.'));
 if(host.includes('xn--'))f.push(mk('idn','Internationalized hostname',20,'Inspect the displayed and encoded domain carefully.'));
 if(host.split('.').length>=5)f.push(mk('nest','Nested subdomains',15,'Identify the actual registered domain before visiting.'));
 if(raw.length>=100)f.push(mk('length','Long address',10,'Long query strings can make the destination difficult to inspect.'));
 if(/login|verify|secure|update|password|kyc|signin/i.test(u.pathname+u.search))f.push(mk('path','Credential-related wording',15,'The address uses account or sign-in related terms.'));
 if(['bit.ly','t.co','tinyurl.com','is.gd','ow.ly'].includes(host))f.push(mk('short','Shortened link',15,'The final destination is not visible from the supplied address.'));
 if(/%[0-9a-f]{2}/i.test(u.pathname+u.search))f.push(mk('encoding','Encoded path or query',5,'Percent encoding may hide the literal text; it is also common in legitimate URLs.'));
 return result('url',f,{Hostname:host,Protocol:u.protocol.slice(0,-1).toUpperCase(),Port:u.port||'Default','Address length':raw.length,'Network access':'None'},null,{notice:disclaimer+' Lexical analysis only. No DNS, reputation, redirects or page contents were queried.',advice:['Open the organization’s known official website independently.','Do not enter credentials through an unsolicited link.']});
}
function bytesOf(x){if(x instanceof Uint8Array)return x;if(x instanceof ArrayBuffer)return new Uint8Array(x);throw Error('Invalid file data.')}
function checkBytes(x){const b=bytesOf(x);if(!b.length||b.length>LIMIT)throw Error('Choose a non-empty file up to 10 MiB.');return b}
const ascii=(b,start,len)=>String.fromCharCode(...b.subarray(start,start+len));
function entropy(b){const n=new Uint32Array(256);for(let i=0;i<b.length;i++)n[b[i]]++;let h=0;for(const k of n)if(k){let p=k/b.length;h-=p*Math.log2(p)}return h}
export async function analyzeFile(name,data){
 const b=checkBytes(data),ext=(String(name).toLowerCase().match(/\.([^.]+)$/)||[])[1]||'',f=[];
 const mz=ascii(b,0,2)==='MZ',pdf=ascii(b,0,5)==='%PDF-',zip=ascii(b,0,2)==='PK',png=b.length>=8&&b[0]===137&&ascii(b,1,3)==='PNG',jpeg=b[0]===255&&b[1]===216;
 const type=mz?'Windows executable header':pdf?'PDF':zip?'ZIP container':png?'PNG image':jpeg?'JPEG image':'Unknown / other';
 const exec=['exe','msi','dll','bat','cmd','ps1','vbs','js','scr','lnk'];
 if(exec.includes(ext))f.push(mk('extension','Executable or script extension',35,'The extension may allow code execution. Do not open unknown executable files.'));
 if(mz)f.push(mk('header','Executable-like header',35,'The content begins with a Windows executable marker.'));
 if(/\.(pdf|docx?|jpg|png|txt)\.(exe|scr|bat|js)$/i.test(String(name)))f.push(mk('double','Disguised double extension',30,'A familiar document extension precedes an executable extension.'));
 if((mz&&!['exe','dll','scr'].includes(ext))||(['pdf'].includes(ext)&&!pdf)||(['png'].includes(ext)&&!png)||(['jpg','jpeg'].includes(ext)&&!jpeg))f.push(mk('mismatch','File extension and signature differ',20,'The first bytes do not match the stated file type.'));
 const sample=b.subarray(0,Math.min(b.length,65536)),h=entropy(sample);
 if(sample.length>=1024&&h>7.6)f.push(mk('entropy','High byte entropy in sample',10,'Compression or encryption can produce high entropy; this is not proof of malware.'));
 const needle='EICAR-STANDARD-ANTIVIRUS-TEST-FILE';
 if(new TextDecoder().decode(sample).includes(needle))f.push(mk('testmarker','Antivirus test marker',100,'A recognized synthetic marker for testing, not a live malware verdict.'));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(c=>c.toString(16).padStart(2,'0')).join('');
 return result('file',f,{'File size':b.length+' bytes',Type:type,Extension:ext||'None','Sample entropy':h.toFixed(2)+' bits/byte','SHA-256':digest,Execution:'Never executed'},null,{notice:disclaimer+' Static header, extension, digest and sample checks only. No antivirus engine or dynamic sandbox is provided.',advice:['Do not run an unfamiliar file.','Verify the source and use a trusted antivirus or managed security team for malware detection.']});
}
export function analyzeVoice(data,transcript,models){
 const b=checkBytes(data),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true);
 if(b.length<44||ascii(b,0,4)!=='RIFF'||ascii(b,8,4)!=='WAVE')throw Error('Upload an uncompressed PCM WAV recording.');
 let fmt=null,start=-1,size=0;
 for(let off=12;off+8<=b.length;){const tag=ascii(b,off,4),len=u32(off+4),p=off+8;if(len>b.length-p)throw Error('Truncated WAV recording.');
  if(tag==='fmt '&&len>=16)fmt={format:u16(p),channels:u16(p+2),rate:u32(p+4),align:u16(p+12),bits:u16(p+14)};
  if(tag==='data'&&start===-1){start=p;size=len;}off=p+len+(len%2);}
 if(!fmt||fmt.format!==1||fmt.channels<1||fmt.channels>8||fmt.rate<8000||fmt.rate>192000||![8,16,24,32].includes(fmt.bits)||fmt.align!==fmt.channels*fmt.bits/8||start<0||size<fmt.align||size%fmt.align)throw Error('Unsupported or invalid PCM WAV encoding.');
 const frames=size/fmt.align,step=Math.max(1,Math.ceil(frames/200000)),wave=new Array(72).fill(0);let count=0,ss=0,peak=0,sil=0,clip=0;
 function value(p){switch(fmt.bits){case 8:return (b[p]-128)/128;case 16:return v.getInt16(p,true)/32768;case 24:{let n=b[p]|b[p+1]<<8|b[p+2]<<16;if(n&0x800000)n-=0x1000000;return n/8388608}case 32:return v.getInt32(p,true)/2147483648}}
 for(let i=0;i<frames;i+=step){let x=0;for(let j=0;j<fmt.channels;j++)x=Math.max(x,Math.abs(value(start+i*fmt.align+j*fmt.bits/8)));peak=Math.max(peak,x);ss+=x*x;count++;if(x<0.01)sil++;if(x>=.98)clip++;let k=Math.min(71,Math.floor(i*72/frames));wave[k]=Math.max(wave[k],x)}
 const details={Duration:(frames/fmt.rate).toFixed(2)+' s','Sample rate':fmt.rate+' Hz',Channels:fmt.channels,'Bit depth':fmt.bits+'-bit','RMS level':Math.round(Math.sqrt(ss/count)*1000)/10+'%','Peak level':Math.round(peak*1000)/10+'%','Quiet samples':Math.round(sil/count*100)+'%','Clipped samples':Math.round(clip/count*100)+'%','Audio authenticity':'Not assessed'};
 const f=[];
 if(clip/count>.02)f.push(mk('clipping','Audio clipping',0,'A noticeable fraction of sampled frames is near clipping; this is a quality observation, not evidence of deception.'));
 if(sil/count>.65)f.push(mk('silence','Mostly quiet audio',0,'The recording contains extended low-amplitude samples; this is not a deepfake indicator.'));
 if(frames/fmt.rate<1)f.push(mk('shortaudio','Very short recording',0,'A short recording offers limited acoustic context.'));
 const text=String(transcript||'').trim();
 if(text.length>20000)throw Error('Transcript must be at most 20,000 characters.');
 const model=text?prediction(text,models?.sms,'SMS model on transcript · unvalidated transfer'):null;
 if(text)f.push(...textEvidence(text));
 return result('voice',f,details,model,{unscored:!text,wave,notice:disclaimer+' Recording metadata and quality checks only; no speaker identification or deepfake classification. Optional pasted transcript is screened separately.',advice:['Verify unusual requests with the person through a known channel.','Recording quality cannot establish whether the speaker is genuine.']});
}
export function makeDemoWave(){const frames=16000,b=new Uint8Array(44+frames*2),v=new DataView(b.buffer);const str=(p,s)=>{for(let i=0;i<s.length;i++)b[p+i]=s.charCodeAt(i)};str(0,'RIFF');v.setUint32(4,b.length-8,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,frames*2,true);for(let i=0;i<frames;i++)v.setInt16(44+i*2,Math.round(Math.sin(i/8000*Math.PI*2*220)*Math.sin(i/frames*Math.PI)*11000),true);return b}
export function summarize(report){return {id:crypto.randomUUID(),channel:report.channel,score:report.score,modelScore:report.model?.score??null,findings:report.findings.length,time:new Date().toISOString()}}
