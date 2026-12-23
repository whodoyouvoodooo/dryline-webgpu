// Drives a throwaway headless Chrome over its debugging port.
// usage: node browser.mjs url outprefix scriptfile   script: async (api)=>{...}
import {spawn} from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import {pathToFileURL} from 'node:url';
const [url,out,script,limit='75']=process.argv.slice(2); // The profile stays between runs: a new one compiles every shader again (20 s). Runs at the same time each need their own slot.
const prof=os.tmpdir()+'/dryline-test-'+(process.env.SLOT??'0'); try{fs.rmSync(prof+'/DevToolsActivePort',{force:true})}catch{}
const exe='C:/Program Files/Google/Chrome/Application/chrome.exe';
const t0=Date.now(),nap=ms=>new Promise(r=>setTimeout(r,ms)); let p,port;
// A Chrome still closing on this profile swallows the new one, so try again until one answers.
for(let n=0;n<4&&!port;n++){p=spawn(exe,['--headless=new','--remote-debugging-port=0','--user-data-dir='+prof,'--no-first-run','--mute-audio','--enable-unsafe-webgpu','--ignore-gpu-blocklist','--window-size=1280,720','about:blank'],{stdio:'ignore'});let gone=false;p.on('exit',()=>gone=true);for(let i=0;i<60&&!port&&!gone;i++){await nap(150);try{const l=fs.readFileSync(prof+'/DevToolsActivePort','utf8').split('\n');if(l[1])port=l}catch{}}if(!port){p.kill();await nap(1000)}}
if(!port){console.log('script error: Chrome did not start');process.exit(1)}
const ws=new WebSocket(`ws://127.0.0.1:${port[0]}${port[1].trim()}`); await new Promise(r=>ws.onopen=r);
let id=0;const wait=new Map(),ctx=[],logs=[],subs=[];
const send=(method,params={},sessionId)=>new Promise(r=>{wait.set(++id,r);ws.send(JSON.stringify({id,method,params,sessionId}))});
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){wait.get(m.id)?.(m);wait.delete(m.id);return}
 if(m.method==='Target.attachedToTarget'){const q=m.params.sessionId;subs.push([q,m.params.targetInfo.type,m.params.targetInfo.url.slice(0,90)]);send('Runtime.enable',{},q);send('Log.enable',{},q);send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},q)}
 if(m.method==='Runtime.executionContextCreated')ctx.push({s:m.sessionId,id:m.params.context.id,o:m.params.context.origin});
 if(m.method==='Runtime.consoleAPICalled')logs.push(m.params.type+': '+m.params.args.map(a=>a.value??a.description??JSON.stringify(a.preview?.properties?.map(q=>q.name+'='+q.value))).join(' '));
 if(m.method==='Runtime.exceptionThrown')logs.push('EXC '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text));
 if(m.method==='Log.entryAdded')logs.push('LOG '+m.params.entry.level+' '+m.params.entry.text+' '+(m.params.entry.url||''))};
const {result:{targetId}}=await send('Target.createTarget',{url:'about:blank'});const {result:{sessionId:S}}=await send('Target.attachToTarget',{targetId,flatten:true});
await send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},S);await send('Runtime.enable',{},S);await send('Log.enable',{},S);await send('Page.enable',{},S);
const api={nap,logs,subs,ctx,send,S,sub:async(q,x)=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true},q);return r.result?.result?.value??r.result?.exceptionDetails?.exception?.description},t:()=>((Date.now()-t0)/1000).toFixed(1),
 shot:async n=>{const r=await send('Page.captureScreenshot',{format:'jpeg',quality:80},S);if(r.result)fs.writeFileSync(`${out}${n}.jpg`,Buffer.from(r.result.data,'base64'));return !!r.result},
 eval:async(x,c)=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true,...(c?{contextId:c}:{})},S);return r.result?.result?.value??r.result?.exceptionDetails?.exception?.description},
 all:async x=>{const o=[];for(const c of ctx)o.push(await api.eval(x,c.id));return o},
 key:async(code,ms=60)=>{const k=code.replace(/^Key|^Digit/,''),v={ShiftLeft:16,Space:32,Comma:188,Escape:27}[code]??k.charCodeAt(0),kk={ShiftLeft:'Shift',Space:' ',Comma:','}[code]??k.toLowerCase();await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:kk,windowsVirtualKeyCode:v},S);await nap(ms);await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:kk,windowsVirtualKeyCode:v},S)},
 down:async code=>{const k=code.replace(/^Key/,'');await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code==='ShiftLeft'?'Shift':k.toLowerCase(),windowsVirtualKeyCode:code==='ShiftLeft'?16:k.charCodeAt(0)},S)},
 up:async code=>{const k=code.replace(/^Key/,'');await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code==='ShiftLeft'?'Shift':k.toLowerCase(),windowsVirtualKeyCode:code==='ShiftLeft'?16:k.charCodeAt(0)},S)},
 mouse:(type,x,y,button='none',buttons=0,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,button,buttons,clickCount:type==='mouseMoved'?0:1,...extra},S)};
await send('Page.navigate',{url},S);
const kill=async()=>{const end=new Promise(r=>p.exitCode!==null?r():p.on('exit',r));send('Browser.close');await Promise.race([end,nap(4000)]);p.kill();await Promise.race([end,nap(2000)]);process.exit(0)};
setTimeout(()=>{console.log('TIME LIMIT');for(const l of [...new Set(logs)].slice(0,40))console.log(l.slice(0,600));kill()},limit*1000);
try{await (await import(pathToFileURL(script).href)).default(api)}catch(e){console.log('script error',e)}
console.log('--- logs');for(const l of [...new Set(logs)].slice(0,40))console.log(l.slice(0,700)); await kill();
