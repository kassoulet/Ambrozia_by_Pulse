// UI test (headless Chrome, CDP) of the whole web app: splash + remembered intro choice, intro play/pause/seek (pixel-identical seek back/forth), menu keys (Down, Enter, Space info, Esc),
// track list / prev / next / deep links (#track=N, #track=13 hidden module), Esc = exit credits and any key = back, help overlay, mobile layout without horizontal scroll.  Exit code 1 on failure.
// Started from b-hyper/tools/uitest.mjs.
import {spawn} from 'child_process';import fs from 'fs';import http from 'http';import path from 'path';import {fileURLToPath} from 'url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'../web');
const srv=http.createServer((q,r)=>{let p=path.join(root,q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';fs.readFile(p,(e,d)=>{if(e){r.writeHead(404);r.end();return;}const m={'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png'};r.writeHead(200,{'content-type':m[path.extname(p)]||'application/octet-stream'});r.end(d);});}).listen(0);
const PORT=9300+Math.floor(Math.random()*500);
const ch=spawn('google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--remote-debugging-port='+PORT,'about:blank'],{stdio:'ignore'});
await new Promise(r=>setTimeout(r,2000));
const tabs=await (await fetch('http://localhost:'+PORT+'/json')).json();const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id])pend[d.id](d);if(d.method==='Runtime.exceptionThrown')console.log('EXC',JSON.stringify(d.params.exceptionDetails).slice(0,300));};
const send=(method,params={})=>new Promise(r=>{pend[++id]=r;ws.send(JSON.stringify({id,method,params}))});
const ev=async e=>(await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true})).result.result.value;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
await send('Runtime.enable');await send('Page.enable');
const URL0=`http://localhost:${srv.address().port}/index.html`;
const open=async(hash='')=>{await send('Page.navigate',{url:URL0+hash});await wait(300);for(let i=0;i<300&&!(await ev('window.demoReady===true'));i++)await wait(200);};
let bad=0;const ok=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)bad++;};
const cur=()=>ev('+document.getElementById("seek").value/10');
const click=id=>ev(`document.getElementById("${id}").click()`);
const seek=async s=>{await ev(`(()=>{const e=document.getElementById("seek");e.value=${s*10};e.dispatchEvent(new Event("input"));})()`);await wait(400);};
const hash=()=>ev(`(()=>{const c=document.querySelector("#c"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i++)h=(h*31+d[i])|0;return h;})()`);
const st=()=>ev('({m:amb.mode,t:amb.ctrack,p:amb.playing})');
const VK={ArrowDown:40,ArrowUp:38,Enter:13,' ':32,Escape:27,ArrowRight:39,PageDown:34,PageUp:33,p:80,'?':191,a:65};
const key=async(k,gap=150)=>{for(const type of['keyDown','keyUp']){await wait(gap);await send('Input.dispatchKeyEvent',{type,key:k,code:k,windowsVirtualKeyCode:VK[k]||k.charCodeAt(0),text:type==='keyDown'&&k.length===1?k:undefined});}};
try{
// --- first visit: splash, no stored choice; the intro is available and skippable
await open();await ev('localStorage.clear()');await open();
ok(await ev('!document.getElementById("go").hidden&&!document.getElementById("gob").hidden'),'splash with the two start buttons');
await click('gointro');await wait(2500);let s=await st();let a=await cur();ok(s.m==='intro'&&s.p&&a>1.5&&a<4.5,'intro plays: '+a);
await click('pp');const p0=await cur();await wait(1200);ok(await cur()===p0,'pause holds in the intro: '+p0);
await seek(30);const h1=await hash();await seek(60);await seek(30);ok(h1===await hash(),'intro seek back/forth: identical pixels');
await key('ArrowRight');ok(Math.abs(await cur()-35)<1,'Right = +5 s: '+await cur());
await click('pp');await wait(1500);ok(await cur()>35.5,'play after seek');
await click('skip');await wait(500);s=await st();a=await cur();ok(s.m==='app'&&a>73&&a<76,'skip intro -> menu, music goes on at '+a);
ok((await ev('localStorage.getItem("amb.start")'))==='intro','choice remembered');
// --- menu: Down scroll, Enter loads, Space info, Esc back
const m0=await hash();await key('ArrowDown');await wait(1500);ok(await hash()!==m0,'Down scrolls the list');
await key('Enter');await wait(1500);s=await st();ok(s.t===10&&(await cur())<3,'Enter loads track 11 (suspiria), position restarts: '+JSON.stringify(s)+await cur());
ok((await ev('location.hash'))==='#track=11','hash follows the track');
await seek(40);ok(Math.abs(await cur()-40)<1,'seek in a module: '+await cur());await click('pp');const q=await cur();await wait(1200);ok(await cur()===q,'pause holds');await key('p');
await key(' ');await wait(700);ok(await ev('amb.menu.mode')===1,'Space = info screen');await key('Escape');await wait(700);s=await st();ok(await ev('amb.menu.mode')===0&&s.m==='app','Esc in info = back, no quit');
// --- list, prev/next, hotspots
await ev('document.querySelector("#tl button[data-i=\\"4\\"]").click()');await wait(1200);s=await st();ok(s.t===4&&(await cur())<3,'track list click -> track 5 (end-part)');
await click('next');await wait(1000);ok((await st()).t===5,'next');await click('prev');await click('prev');await wait(1000);ok((await st()).t===3,'prev x2');
// --- help
await key('?');ok(await ev('!document.getElementById("help").hidden'),'? opens help');await key('Escape');ok(await ev('document.getElementById("help").hidden'),'Esc closes help');
// --- exit credits and back
await key('Escape');await wait(700);s=await st();ok(s.m==='exit'&&!s.p,'Esc in the menu = quit to the (blank) DOS screen, music stopped');
const hx=await hash();await key('a');await wait(500);s=await st();ok(s.m==='app'&&await hash()!==hx,'any key = back to the menu');
// --- hidden module + deep links
await open('#track=13');await click('goskip');await wait(1500);s=await st();ok(s.m==='happy'&&s.t===12&&s.p,'#track=13 = hidden happy end');
await seek(20);ok(Math.abs(await cur()-20)<1,'seek in happy end');await key('Enter');await wait(500);ok((await st()).m==='exit','key in happy end = exit (credits)');
await open('#track=3');await click('goskip');await wait(1500);s=await st();ok(s.m==='app'&&s.t===2&&s.p,'#track=3 deep link');
// --- remembered choice: skip button is primary when stored
await open();await ev('localStorage.setItem("amb.start","skip")');await open();ok(await ev('document.getElementById("goskip").classList.contains("pri")&&amb.mode==="app"'),'stored skip: app shown directly');
await click('goskip');await wait(800);a=await cur();ok(a>73&&(await st()).p,'skip start: music from 73.3 s: '+a);
await seek(10);await wait(300);ok((await st()).m==='intro','seek back into the intro replays it');
// --- mobile layout
await send('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:2,mobile:true});await open();
ok(await ev('document.documentElement.scrollWidth<=window.innerWidth+1'),'phone width: no horizontal scroll');
ok(await ev('(()=>{const r=document.getElementById("stage").getBoundingClientRect();return Math.abs(r.width/r.height-4/3)<0.02;})()'),'stage is 4:3');
}catch(e){console.log('FAIL',e);bad++;}
ch.kill();srv.close();process.exit(bad?1:0);
