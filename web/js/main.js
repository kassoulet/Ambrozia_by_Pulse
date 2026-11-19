// main.js - player: 640x480 canvas shown 4:3 (VESA mode 0x4101 has square pixels), music via libopenmpt (chiptune3), pause + seek anywhere.
import {Amb,HZ,W,H} from './demo.js';
import {Menu} from './menu.js';
const NAMES='ambrozia bboat2 celtic cryboy end-part field-da forest fountain voyage mystyles suspiria untouch'.split(' ');   // order of the original's table 0x1e570 = track index of the menu
const $=id=>document.getElementById(id);
const get=async n=>{const r=await fetch('assets/'+n);if(!r.ok)throw new Error(n);return r;};
const gz=async n=>new Uint8Array(await new Response((await get(n+'.bin.gz')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const a={meta:await (await get('amb.json')).json(),xm:await (await get('xm_times.json')).json()};
for(const n of['logo','picb','pic','mask1','mask2','cover','track','ovl','menu','itab'])a[n]=await gz(n);
const d=new Amb(a),introEnd=d.last/HZ;let dur=a.xm.length,introMode=true,menu=null,mU=0,lastTrack=-1,lastLoad=0,lastWall=performance.now()/1000;window.demo=d;
const cvs=$('c'),ctx=cvs.getContext('2d'),img=ctx.createImageData(W,H),sk=$('seek');
let playing=false,tBase=0,wall0=0,cp=null,ac=null,buf=null,ended=false,seekAt=-1,started=false,muted=false,lastK=-2;
const now=()=>performance.now()/1000,cur=()=>playing?Math.min(dur,tBase+(now()-wall0)):tBase;
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
function mkMenu(){d.renderTo(d.last);menu=new Menu(a,d.scr,d.dac,d.counter,onEnter);$('mc').hidden=false;}
function paint(){const m=menu,P=new Uint32Array(256),o=new Uint32Array(img.data.buffer),px=m.pix;   // 6-bit DAC -> 8 bit; mode 13h (320x200) is stretched to 4:3
  for(let i=0;i<256;i++){const c=j=>{const v=m.dac[i*3+j]&63;return(v<<2)|(v>>4);};P[i]=0xff000000|(c(2)<<16)|(c(1)<<8)|c(0);}
  if(!m.mode)for(let i=0;i<W*H;i++)o[i]=P[px[i]];else for(let y=0;y<H;y++){const r=Math.floor(y*200/H)*320;for(let x=0;x<W;x++)o[y*W+x]=P[px[r+(x>>1)]];}
  ctx.putImageData(img,0,0);$('mt').textContent=menu.mode?'info screen (Esc / Info = back)':'track '+(menu.idx+1)+'/12: '+NAMES[menu.idx];}
function draw(t){
  if(introMode){if(t<introEnd){if(menu){menu=null;$('mc').hidden=true;lastK=-2;}}else{if(!menu)mkMenu();mU=(t-introEnd)*300;if(mU<menu.U)mkMenu();}}
  if(menu){menu.run(Math.floor(mU));paint();return;}
  const k=Math.floor(t*HZ+1e-6);if(k===lastK)return;lastK=k;d.renderTo(k).rgba(img.data);ctx.putImageData(img,0,0);}
// Enter in the menu: the original stops the module and loads/plays the selected one (held key = repeated, so ignore reloads of the same track within 1 s)
async function onEnter(i){if(!cp||(i===lastTrack&&now()-lastLoad<1))return;lastTrack=i;lastLoad=now();introMode=false;
  const b=await (await get('music/'+NAMES[i]+'.xm')).arrayBuffer();buf=b;ended=false;tBase=0;wall0=now();cp.play(b);if(!playing){playing=true;sync();}}
const KEYS={ArrowUp:0x48,ArrowDown:0x50,Enter:0x1c,F1:0x3b,Backspace:0x0e,' ':0x39,'1':2,Escape:1};
const tap=(sc,hold=4)=>{if(!menu)return;const u=Math.floor(mU);menu.key(sc,u);menu.key(sc|0x80,u+hold);};   // hold > 3 U: exactly one poll sees it; Esc needs > 5 U (one retrace)
async function initAudio(){
  const {ChiptuneJsPlayer}=await import('../vendor/chiptune3.js');
  ac=new AudioContext();cp=new ChiptuneJsPlayer({context:ac,repeatCount:0,interpolationFilter:8});
  cp.gain.connect(ac.destination);
  await new Promise(r=>cp.onInitialized(r));
  buf=await (await get('music/mystyles.xm')).arrayBuffer();
  // keep visuals locked to the module clock (worklet pos minus output latency); ignore stale messages right after a seek
  cp.onProgress(m=>{if(!playing||now()-seekAt<0.15)return;const p=m.pos-((ac.outputLatency||0)+(ac.baseLatency||0));if(Math.abs(p-cur())>0.05){tBase=Math.max(0,p);wall0=now();}});
  cp.onEnded(()=>{playing=false;ended=true;tBase=dur;sync();});
  cp.onMetadata(m=>{if(!introMode&&m.dur){dur=m.dur;sk.max=Math.round(dur*10);}});
  cp.play(buf);
}
function sync(){$('pp').textContent=playing?'Pause':'Play';}
async function play(){
  if(!started){started=true;$('go').remove();await initAudio().catch(e=>console.error(e));tBase=0;}
  else if(cp&&ended){ended=false;tBase=0;cp.play(buf);}
  else if(cp){cp.unpause();}
  if(tBase>=dur-0.05)seek(0);
  playing=true;wall0=now();ac&&ac.resume();sync();
}
function pause(){if(!playing)return;tBase=cur();playing=false;cp&&cp.pause();sync();}
function seek(t){t=Math.max(0,Math.min(dur-0.01,t));tBase=t;wall0=now();seekAt=now();cp&&cp.setPos(t);draw(t);}
const toggle=()=>playing?pause():play();
$('pp').onclick=toggle;$('go').onclick=()=>play();
$('b10').onclick=()=>seek(cur()-10);$('f10').onclick=()=>seek(cur()+10);
$('fs').onclick=()=>{document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();};
sk.max=Math.round(dur*10);sk.oninput=()=>seek(sk.value/10);let drag=false;sk.onpointerdown=()=>{drag=true;};addEventListener('pointerup',()=>{drag=false;});
cvs.ondblclick=()=>$('fs').click();
$('mup').onclick=()=>tap(0x48);$('mdn').onclick=()=>tap(0x50);$('men').onclick=()=>tap(0x1c);$('min').onclick=()=>menu&&(menu.mode?tap(1,6):tap(0x39));
addEventListener('keyup',e=>{const sc=KEYS[e.key];if(menu&&sc&&e.target!==sk)menu.key(sc|0x80,Math.floor(mU));});
addEventListener('keydown',e=>{const k=e.key,big=e.shiftKey?10:5;
  if(menu&&started&&KEYS[k]&&!(e.target===sk&&k===' ')){e.preventDefault();if(!e.repeat)menu.key(KEYS[k],Math.floor(mU));return;}   // menu phase: Up/Down/Enter/Space(F1,Backspace)=info/1=blink/Esc=leave info
  if(menu&&(k==='p'||k==='P')){toggle();return;}
  if(e.target===sk&&(k==='ArrowLeft'||k==='ArrowRight'))e.preventDefault();
  if(k===' '){e.preventDefault();toggle();}else if(k==='ArrowLeft')seek(cur()-big);else if(k==='ArrowRight')seek(cur()+big);
  else if(k==='Home')seek(0);else if(k==='End')seek(dur-1);else if(k==='f'||k==='F')$('fs').click();
  else if(k==='m'||k==='M'){muted=!muted;cp&&cp.setVol(muted?0:1);}});
function loop(){const w=now(),dt=w-lastWall;lastWall=w;if(playing&&menu&&!introMode)mU+=dt*300;const t=cur();if(!drag)sk.value=Math.round(t*10);$('tm').textContent=fmt(t)+' / '+fmt(dur);if(playing||(menu&&!introMode))draw(t);requestAnimationFrame(loop);}
window.demoReady=true;$('go').textContent='Click or press Space to start (sound on)';draw(0);loop();
