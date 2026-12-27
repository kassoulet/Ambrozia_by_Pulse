// main.js - the whole music disk as a web app: intro (pure function of the music position), track menu + info screen (menu.js, runs on wall-clock time like the
// original's poll loop), per-track art, hidden "happy end" module + end card, exit credits screen.  640x480 canvas shown 4:3, music via libopenmpt (chiptune3).
// Seek = module position (the intro frame is a pure function of it); in the menu the screen is live state, so seek bar / pause only act on the music.
import {Amb,HZ,W,H} from './demo.js';
import {Menu} from './menu.js';
import {PlayClock} from './playclock.js';
const $=id=>document.getElementById(id);
const get=async n=>{const r=await fetch('assets/'+n);if(!r.ok)throw new Error(n);return r;};
const gz=async n=>new Uint8Array(await new Response((await get(n+'.bin.gz')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const ls={get:k=>{try{return localStorage.getItem('amb.'+k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem('amb.'+k,v);}catch(e){}}};
const a={meta:await (await get('amb.json')).json(),xm:await (await get('xm_times.json')).json(),ex:await (await get('extra.json')).json()};
for(const n of['logo','picb','pic','mask1','mask2','cover','track','ovl','menu','itab','happy'])a[n]=await gz(n);
const NAMES=a.ex.names,HAPPY=12,d=new Amb(a);
// The intro's row table has the exact tempo, 114 BPM; libopenmpt rounds a tick down to whole samples (1052 instead of 1052.63 at 48 kHz, the rate the AudioContext is made with), so it
// plays SPEED seconds of the table in one second. All times here are the module's. (tools/rowtest.mjs)
const RATE=48000,SPEED=Math.floor(RATE*2.5/114)/(RATE*2.5/114),introEnd=d.last/HZ*SPEED;window.demo=d;
const cvs=$('c'),ctx=cvs.getContext('2d'),img=ctx.createImageData(W,H),sk=$('seek'),o32=new Uint32Array(img.data.buffer);
let mode='intro',menu=null,mU=0,ctrack=-1,lastTrack=-1,lastLoad=0,lastWall=performance.now()/1000,dur=a.xm.length,lastK=-2,loadId=0,lastIdx=9;   // ctrack: -1 = the intro's mystyles, 0..11, 12 = happy end
let playing=false,cp=null,ac=null,buf=null,ended=false,started=false,opened=false,muted=false,vol=1,drag=false;
const now=()=>performance.now()/1000;
// The clock is tied to the audio clock, and the module is put where the picture is, to the sample. It says which time the module player is at; what is heard is `latency` behind it,
// and so is the picture, which waits for that moment at a start or a jump (drawn: it never steps back).
// reading outputLatency can freeze the page for good in Firefox, so it is not read there; the picture is then early by that (unmeasured) delay
const FIREFOX=/firefox/i.test(navigator.userAgent),latency=()=>FIREFOX||!ac?0:(ac.outputLatency||0)+(ac.baseLatency||0);
const clock=new PlayClock();let drawn=0;
const cur=()=>{const t=clock.read();return Math.min(dur,clock.playing?drawn=Math.max(drawn,t-latency()):t);};
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
// ---- display: 6-bit VGA DAC -> 8 bit like the harness ((v<<2)|(v>>4)); 320x200 (mode 13h) and 720x400 (text) are stretched to the 4:3 canvas
function paint(pix,dac,w,h){const P=new Uint32Array(256);
  for(let i=0;i<256;i++){const c=j=>{const v=dac[i*3+j]&63;return(v<<2)|(v>>4);};P[i]=0xff000000|(c(2)<<16)|(c(1)<<8)|c(0);}
  if(w===W&&h===H)for(let i=0;i<W*H;i++)o32[i]=P[pix[i]];
  else for(let y=0;y<H;y++){const r=Math.floor(y*h/H)*w,s=W/w;for(let x=0;x<W;x++)o32[y*W+x]=P[pix[r+Math.floor(x/s)]];}
  ctx.putImageData(img,0,0);}
// exit credits: the original's printf text in VGA text mode 3 (80x25, 9x16 cells = 720x400, grey on black)
function textScreen(){const f=a.ex.font,pix=new Uint8Array(720*400),dac=new Uint8Array(768);dac.set([42,42,42],3);   // 9x16 cells: glyph rows are 3 hex digits = 9 bits
  a.ex.text.split('\n').forEach((l,y)=>{if(y>24)return;[...l].forEach((ch,x)=>{const g=f[ch];if(!g||x>79)return;for(let r=0;r<16;r++){const b=parseInt(g.substr(r*3,3),16);for(let c=0;c<9;c++)if(b&(256>>c))pix[(y*16+r)*720+x*9+c]=1;}});});
  return[pix,dac,720,400];}
// ---- modes
function setHint(t){$('hint').hidden=!t;$('hint').textContent=t||'';}
function enterApp(){d.renderTo(d.last);menu=new Menu(a,d.scr,d.dac,d.counter,onEnter,onQuit);mU=0;mode='app';lastK=-2;setHint('');ui();}
// Esc / S: main stops the module, restores text mode 3 and returns: a cleared text screen (the DOS prompt), NO credits.  The credits are only printed by the hidden-module path (0x101254), after its end card.
function exitScreen(credits){mode='exit';menu=null;if(cp&&playing){halt(cur());cp.stop();ended=true;}
  paint(...(credits?textScreen():[new Uint8Array(720*400),new Uint8Array(768),720,400]));
  setHint(credits?'The credits the original prints after the hidden module. Any key or click: back to the music disk':'Back at the DOS prompt (Esc / S quit the original). Any key or click: start again');ui();}
const onQuit=()=>exitScreen(false);
function restart(){enterApp();menu.select(lastIdx);ctrack=-2;history.replaceState(null,'',location.pathname);ui();}
function showHappy(){menu=null;mode='happy';loadTrack(HAPPY);paint(a.happy.subarray(0,64000),a.happy.subarray(64000),320,200);setHint('Hidden module "happy end" (original: ESA / fudGe on the command line). Any key = credits and exit, like the original');ui();}
// play a module from a time on
function playModule(b,at=0){clock.stop();buf=b;ended=false;lastK=-2;cp.play(b);cp.pause();clock.seek(at);begin();}
function begin(){playing=true;drawn=clock.read();clock.start();}
function halt(t){playing=false;clock.stop();clock.seek(t);}
async function loadTrack(i){if(!cp||!opened)return;const id=++loadId;ctrack=i;if(i<HAPPY)lastIdx=i;
  const b=await (await get('music/'+(i===HAPPY?'happy-end.xm':NAMES[i]))).arrayBuffer();if(id!==loadId)return;
  playModule(b);if(vol!==1||muted)cp.setVol(muted?0:vol);
  history.replaceState(null,'','#track='+(i+1));ui();}
// Enter in the menu: the original stops the module and loads/plays the selected one (held key = repeated, so ignore reloads of the same track within 1 s)
function onEnter(i){if(!cp||(i===lastTrack&&now()-lastLoad<1))return;lastTrack=i;lastLoad=now();loadTrack(i);}
function go(i){if(!started)return;i=((i%13)+13)%13;if(i===HAPPY){showHappy();return;}if(mode!=='app'||!menu)enterApp();menu.select(i);lastTrack=i;lastLoad=now();loadTrack(i);}
const step=dl=>{if(!started)return;go((lastIdx+dl+12)%12);};
function skipIntro(){if(!started||mode!=='intro')return;seek(introEnd);}
async function replayIntro(){if(!started)return;const id=++loadId;ctrack=-1;mode='intro';menu=null;setHint('');history.replaceState(null,'',location.pathname);
  if(!cp||!opened)return;const b=await (await get('music/mystyles.xm')).arrayBuffer();if(id!==loadId)return;dur=a.xm.length;playModule(b);ui();draw(0);}
// ---- keyboard / mouse
const KEYS={ArrowUp:0x48,ArrowDown:0x50,Enter:0x1c,F1:0x3b,Backspace:0x0e,' ':0x39,'1':2};
const tap=(sc,hold=4)=>{if(!menu)return;const u=Math.floor(mU);menu.key(sc,u);menu.key(sc|0x80,u+hold);};   // hold > 3 U: exactly one poll sees it; Esc needs > 5 U (one retrace)
// Esc: in the info screen it must be seen by exactly one retrace poll (0x25a30a) and be gone before the menu poll right after it, which would quit (the original's quirk, see NOTES):
// press at u, release 1 U after the next retrace boundary W (the info loop wakes at multiples of 5 U); in the menu one tick poll (3 U) sees a 6 U press
const tapEsc=()=>{if(!menu)return;const u=Math.floor(mU);if(menu.mode){menu.key(1,u);menu.key(0x81,Math.ceil(u/5)*5+1);}else tap(1,6);};
const toggleHelp=on=>{$('help').hidden=on===undefined?!$('help').hidden:!on;};
function leaveSpecial(){if(mode==='happy'){exitScreen(true);return true;}if(mode==='exit'){restart();return true;}return false;}
addEventListener('keyup',e=>{const sc=KEYS[e.key];if(menu&&mode==='app'&&sc)menu.key(sc|0x80,Math.floor(mU));});
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const k=e.key,big=e.shiftKey?10:5;
  if(!$('help').hidden){if(k==='Escape'||k==='?'||k==='h'||k==='H'||k==='F1'||k==='Enter'){toggleHelp(false);e.preventDefault();}return;}
  if(!started){if(e.target.tagName!=='BUTTON'&&(k===' '||k==='Enter')){e.preventDefault();start(ls.get('start')||'skip');}return;}
  if(k==='?'||k==='h'||k==='H'){toggleHelp(true);e.preventDefault();return;}
  if(k==='f'||k==='F'){$('fs').click();return;}
  if(k==='m'||k==='M'){$('mute').click();return;}
  if(k==='+'||k==='='||k==='-'){setVol(vol+(k==='-'?-.1:.1));return;}
  if(k==='ArrowLeft'||k==='ArrowRight'){e.preventDefault();seek(cur()+(k==='ArrowLeft'?-big:big));return;}
  if(k==='Home'){seek(0);return;}if(k==='End'){seek(dur-1);return;}
  if(k==='PageUp'||k==='PageDown'){e.preventDefault();step(k==='PageUp'?-1:1);return;}
  if(k==='p'||k==='P'){toggle();return;}
  if(mode==='exit'||mode==='happy'){if(['Shift','Control','Alt','Meta','Tab'].includes(k))return;e.preventDefault();leaveSpecial();return;}
  if(mode==='intro'){if(k===' '){e.preventDefault();toggle();}else if(k==='Enter'||k==='Escape')skipIntro();return;}
  if(!menu)return;
  if(KEYS[k]){e.preventDefault();if(!e.repeat)menu.key(KEYS[k],Math.floor(mU));}   // Up/Down/Enter/Space(F1,Backspace)=info/1=blink
  else if(k==='Escape'){e.preventDefault();tapEsc();}                                // info -> back; menu -> quit (the key must not stay down, see NOTES: the poll right after the info screen still reads it)
  else if(k==='s'||k==='S')tap(0x13,6);});
// canvas: the original has no mouse; hotspots = its two arrows and three names (x/y from the blit addresses 0x3834d / 0x3fb4d / 0x3a3f2)
cvs.addEventListener('click',e=>{if(!started)return;if(leaveSpecial())return;if(mode==='intro'){toggle();return;}if(!menu)return;
  const r=cvs.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;
  if(menu.mode){tapEsc();return;}
  if(x>=461&&x<497&&y>=359&&y<407)tap(0x48);else if(x>=461&&x<497&&y>=407&&y<455)tap(0x50);
  else if(x>=498&&y>=372&&y<477)go((menu.idx+Math.floor((y-372)/35))%12);});
// ---- audio
async function initAudio(){
  const {ChiptuneJsPlayer}=await import('../vendor/chiptune3.js');
  ac=new AudioContext({sampleRate:RATE});cp=new ChiptuneJsPlayer({context:ac,repeatCount:0,interpolationFilter:8});
  cp.gain.connect(ac.destination);
  await new Promise(r=>cp.onInitialized(r));
  cp.onEnded(()=>{if(!playing)return;halt(dur);ended=true;ui();if($('auto').checked&&mode==='app'&&ctrack!==HAPPY)go(((ctrack<0?9:ctrack)+1)%12);});   // the original never advances by itself (MIDASplayModule(loop=0)); this is an option
  cp.onMetadata(m=>{if(m.dur){dur=m.dur;sk.max=Math.round(dur*10);}});
  buf=await (await get('music/mystyles.xm')).arrayBuffer();
  cp.play(buf);cp.pause();                                           // silent until clock.start()
  clock.attach(ac,cp);await clock.wake();
}
async function start(choice){if(started)return;started=true;$('go').hidden=true;if($('remember').checked)ls.set('start',choice);
  await initAudio().catch(e=>{console.error(e);cp=null;});opened=true;ctrack=-1;const t=location.hash.match(/track=(\d+)/);
  if(choice==='skip'&&t&&+t[1]>=1&&+t[1]<=13){go(+t[1]-1);return;}
  if(choice==='skip'){if(mode!=='app')enterApp();clock.seek(introEnd);}   // the original's menu starts when mystyles reaches 73.3 s, the music goes on
  else{mode='intro';menu=null;lastK=-2;clock.seek(0);}
  if(vol!==1||muted)cp&&cp.setVol(muted?0:vol);begin();ui();}
function pause(){if(!playing)return;halt(cur());ui();}
function play(){if(!opened)return;if(cp&&ended)playModule(buf);else{if(cur()>=dur-0.05)seek(0);begin();}ac&&ac.resume();ui();}
const toggle=()=>playing?pause():play();
function seek(t){t=Math.max(0,Math.min(dur-0.01,t));if(ended&&cp){ended=false;cp.play(buf);cp.pause();}drawn=t;clock.seek(t);
  if(ctrack===-1&&mode==='app'&&t<introEnd-0.005){mode='intro';menu=null;lastK=-2;}   // seeking the intro's mystyles back into the intro replays the script
  draw(t);}
function setVol(v){vol=Math.max(0,Math.min(1,v));$('vol').value=Math.round(vol*100);if(muted&&vol>0)muted=false;cp&&cp.setVol(muted?0:vol);ui();}
// ---- frame
function draw(t){
  if(mode==='intro'){if(t>=introEnd)enterApp();else{const k=Math.floor(t/SPEED*HZ+1e-6);if(k===lastK)return;lastK=k;d.renderTo(k).rgba(img.data);ctx.putImageData(img,0,0);return;}}
  if(mode==='app'&&menu){const m=menu;m.run(Math.floor(mU));if(menu===m)paint(m.pix,m.dac,m.w,m.h);}}
function ui(){$('pp').textContent=playing?'Pause':'Play';$('mute').textContent=muted||!vol?'Muted':'Vol';
  $('skip').hidden=mode!=='intro';$('replay').hidden=mode==='intro';
  $('mt').textContent=mode==='intro'?'intro (Enter = skip)':mode==='exit'?'exit screen':mode==='happy'?'hidden track: happy end':(menu&&menu.mode?'info screen (Esc = back)':'')+(ctrack>=0?' '+(ctrack+1)+'/12 '+NAMES[ctrack]:' mystyles.xm');
  document.querySelectorAll('#tl button').forEach(b=>b.classList.toggle('on',+b.dataset.i===ctrack||(ctrack===-1&&+b.dataset.i===9)));}
function loop(){const w=now(),dt=Math.min(.25,w-lastWall);lastWall=w;if(mode==='app')mU+=dt*300;const t=cur();if(!drag)sk.value=Math.round(t*10);$('tm').textContent=fmt(t)+' / '+fmt(dur);
  if(mode==='app'||(mode==='intro'&&playing))draw(t);requestAnimationFrame(loop);}
// ---- wiring
$('pp').onclick=()=>started?toggle():start(ls.get('start')||'skip');$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('b5').onclick=()=>seek(cur()-5);$('f5').onclick=()=>seek(cur()+5);$('skip').onclick=skipIntro;$('replay').onclick=replayIntro;
$('fs').onclick=()=>{document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();};
$('mute').onclick=()=>{muted=!muted;cp&&cp.setVol(muted?0:vol);ui();};$('vol').oninput=e=>setVol(e.target.value/100);
$('info').onclick=()=>{if(mode==='app'&&menu)menu.mode?tapEsc():tap(0x39);};$('hp').onclick=()=>toggleHelp(true);$('helpx').onclick=()=>toggleHelp(false);
$('auto').checked=ls.get('auto')==='1';$('auto').onchange=e=>ls.set('auto',e.target.checked?'1':'0');
sk.oninput=()=>seek(sk.value/10);sk.onpointerdown=()=>{drag=true;};addEventListener('pointerup',()=>{drag=false;});
addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(b&&b.id!=='go')b.blur();});   // keep keys (Space!) for the app, not for the last clicked button
$('goskip').onclick=()=>start('skip');$('gointro').onclick=()=>start('intro');
addEventListener('hashchange',()=>{const t=location.hash.match(/track=(\d+)/);if(started&&t)go(+t[1]-1);else if(started&&location.hash==='#intro')replayIntro();});
// track list: the original's own name bitmaps (140x35, entry i at 0x19071c + i*0x1324) with the cover palette
const tl=$('tl'),cp6=a.meta.pal_cover;
for(let i=0;i<13;i++){const li=document.createElement('li'),b=document.createElement('button'),sp=document.createElement('span');b.dataset.i=i;
  if(i<12){const c=document.createElement('canvas');c.width=140;c.height=35;const x=c.getContext('2d'),im=x.createImageData(140,35),o=new Uint32Array(im.data.buffer);
    for(let p=0;p<140*35;p++){const v=a.menu[i*0x1324+p]*3,q=j=>{const t=cp6[v+j]&63;return(t<<2)|(t>>4);};o[p]=0xff000000|(q(2)<<16)|(q(1)<<8)|q(0);}
    x.putImageData(im,0,0);b.append(c);sp.textContent=(i+1)+'. '+a.ex.titles[i]+' ('+NAMES[i]+')';b.title='Play '+a.ex.titles[i];}
  else{li.className='bonus';sp.textContent='13. happy end (hidden: ESA / fudGe)';b.title='Hidden module of the original';}
  b.append(sp);li.append(b);tl.append(li);b.onclick=()=>started?go(i):start('skip').then(()=>go(i));}
{const t=location.hash.match(/track=(\d+)/),pref=ls.get('start');if(location.hash==='#intro'){mode='intro';}else if(t||pref==='skip')enterApp();
 draw(0);
 const pb=pref==='intro'?$('gointro'):$('goskip');pb.classList.add('pri');if(pref==='intro')$('goskip').classList.remove('pri');
 $('gomsg').hidden=true;$('gob').hidden=false;pb.focus();ui();}
window.demoReady=true;window.amb={go,start,step,seek,toggle,cur,get mode(){return mode;},get menu(){return menu;},get ctrack(){return ctrack;},get playing(){return playing;}};
loop();
