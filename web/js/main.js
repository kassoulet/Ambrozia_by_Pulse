// main.js - player: 640x480 canvas shown 4:3 (VESA mode 0x4101 has square pixels), music via libopenmpt (chiptune3), pause + seek anywhere.
import {Amb,HZ,W,H} from './demo.js';
const $=id=>document.getElementById(id);
const get=async n=>{const r=await fetch('assets/'+n);if(!r.ok)throw new Error(n);return r;};
const gz=async n=>new Uint8Array(await new Response((await get(n+'.bin.gz')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const a={meta:await (await get('amb.json')).json(),xm:await (await get('xm_times.json')).json()};
for(const n of['logo','picb','pic','mask1','mask2','cover','track','ovl'])a[n]=await gz(n);
const d=new Amb(a),dur=a.xm.length;window.demo=d;
const cvs=$('c'),ctx=cvs.getContext('2d'),img=ctx.createImageData(W,H),sk=$('seek');
let playing=false,tBase=0,wall0=0,cp=null,ac=null,buf=null,ended=false,seekAt=-1,started=false,muted=false,lastK=-2;
const now=()=>performance.now()/1000,cur=()=>playing?Math.min(dur,tBase+(now()-wall0)):tBase;
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
function draw(t){const k=Math.floor(t*HZ+1e-6);if(k===lastK)return;lastK=k;d.renderTo(k).rgba(img.data);ctx.putImageData(img,0,0);}
async function initAudio(){
  const {ChiptuneJsPlayer}=await import('../vendor/chiptune3.js');
  ac=new AudioContext();cp=new ChiptuneJsPlayer({context:ac,repeatCount:0,interpolationFilter:8});
  cp.gain.connect(ac.destination);
  await new Promise(r=>cp.onInitialized(r));
  buf=await (await get('music/mystyles.xm')).arrayBuffer();
  // keep visuals locked to the module clock (worklet pos minus output latency); ignore stale messages right after a seek
  cp.onProgress(m=>{if(!playing||now()-seekAt<0.15)return;const p=m.pos-((ac.outputLatency||0)+(ac.baseLatency||0));if(Math.abs(p-cur())>0.05){tBase=Math.max(0,p);wall0=now();}});
  cp.onEnded(()=>{playing=false;ended=true;tBase=dur;sync();});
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
addEventListener('keydown',e=>{const k=e.key,big=e.shiftKey?10:5;
  if(e.target===sk&&(k==='ArrowLeft'||k==='ArrowRight'))e.preventDefault();
  if(k===' '){e.preventDefault();toggle();}else if(k==='ArrowLeft')seek(cur()-big);else if(k==='ArrowRight')seek(cur()+big);
  else if(k==='Home')seek(0);else if(k==='End')seek(dur-1);else if(k==='f'||k==='F')$('fs').click();
  else if(k==='m'||k==='M'){muted=!muted;cp&&cp.setVol(muted?0:1);}});
function loop(){const t=cur();if(!drag)sk.value=Math.round(t*10);$('tm').textContent=fmt(t)+' / '+fmt(dur);if(playing)draw(t);requestAnimationFrame(loop);}
window.demoReady=true;$('go').textContent='Click or press Space to start (sound on)';draw(0);loop();
