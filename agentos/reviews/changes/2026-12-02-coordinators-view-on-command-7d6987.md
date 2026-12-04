---
type: Advice
title: The Coordinator's view on a command
description: Fine.
generated:
  by: AgentOS
  at: '2026-12-02T18:47:25.080172+00:00'
---

# The Coordinator's view on a command

**Fine.** This is what the review asked for: it starts a headless Edge with a throwaway profile, extensions and background networking off, and saves screenshots of the local design pages into design/screenshots. It only opens a debugging port on this machine while it runs. The request is cut off, so check that the end closes Edge and deletes the temporary .review-browser- folder it makes in the task folder.

The request: `@'
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root='B:/Development/AgenticOSProjects/Prysmix/.tenuvah/worktrees/8807f0142650-ad08f3069a62', d=path.join(root,'design'), out=path.join(d,'screenshots');
fs.mkdirSync(out,{recursive:true});
const profile=fs.mkdtempSync(path.join(root,'.review-browser-'));
const edge=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--disable-extensions','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true});
(async()=>{
const endpoint=await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Browser startup timeout')),25000);edge.stderr.on('data',buf=>{const m=String(buf).match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);ok(m[1]);}});edge.once('error',fail)});
const pages=await(await fetch('http://'+new URL(endpoint).host+'/json/list')).json();
const ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);
const pending=new Map();let id=0;
ws.onmessage=e=>{let m=JSON.parse(e.data);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
async function call(method,params={}){const i=++id;let p=new Promise(r=>pending.set(i,r));ws.send(JSON.stringify({id:i,method,params}));let m=await p;if(m.error)throw Error(JSON.stringify(m.error));return m.result}
for(const [width,height] of [[1024,768],[640,480]]){
await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
for(const page of ['splash','file-open','about','error','loading']){
let url=pathToFileURL(path.join(d,page+'.html')).href;
await call('Page.navigate',{url});let ready=false;
for(let n=0;n<100;n++){let r=await call('Runtime.evaluate',{expression:'location.href==='+JSON.stringify(url)+' && document.readyState==="complete" && [...document.images].every(i=>i.complete && i.naturalWidth>0)'});if(r.result.value){ready=true;break}await new Promise(r=>setTimeout(r,80))}
if(!ready)throw Error('Page or asset missing: '+page);
let check=await call('Runtime.evaluate',{expression:`(()=>{
let boxes=[...document.querySelectorAll('.splash,.hud,.chev,.print,.card,.pill,.grip,dialog,.actions>*')].map(el=>[el.className||el.tagName,el.getBoundingClientRect()]);
for(let [name,b] of boxes)if(b.left<0||b.right>innerWidth||b.top<0||b.bottom>innerHeight)return name+' clipped';
for(let [i,[n,a]] of boxes.entries())for(let [m,b] of boxes.slice(i+1))if(!document.querySelector('dialog') && a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)return n+' overlaps '+m;
let dlg=document.querySelector('dialog');if(dlg && dlg.scrollHeight>dlg.clientHeight+1)return 'dialog overflow';
return getComputedStyle(document.elementFromPoint(innerWidth-6,innerHeight-6)).cursor==='nwse-resize'?'pass':'grip blocked';})()`});
if(check.result.value!=='pass')throw Error(page+' '+width+' '+check.result.value);
let shot=await call('Page.captureScreenshot',{format:'png'});let name=page+'-'+width+'x'+height+'.png';fs.writeFileSync(path.join(out,name),Buffer.from(shot.data,'base64'));console.log(name);
}}
await call('Browser.close');ws.close();
})().catch(e=>{console.error(e);edge.kill();process.exitCode=1}).finally(()=>{edge.once('close',()=>{if(path.dirname(profile)===path.resolve(root)&&path.basename(profile).startsWith('.review-browser-'))fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});});});
'@ | node -`
