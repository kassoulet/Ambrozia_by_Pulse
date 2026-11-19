// node tools/dump_menu.mjs OUTDIR "U:sc,U:sc,.." MENUT [step=100] : render the track menu / info screen (web/js/menu.js) for menu ticks 0..MENUT-1 with the same key script as re/harness.py MENU mode
//    writes f%05d.bin (w*h indices + 768 RGB palette) every `step` ticks for tools/cmp.py, and crc.json (crc32 of every tick, same definition as harness crc.json)
import {readFileSync,writeFileSync,mkdirSync} from 'fs';import {gunzipSync,crc32} from 'zlib';
import {Amb} from '../web/js/demo.js';import {Menu} from '../web/js/menu.js';
const A=new URL('../web/assets/',import.meta.url).pathname,[out,keys,T,step=100]=process.argv.slice(2);mkdirSync(out,{recursive:true});
const a={meta:JSON.parse(readFileSync(A+'amb.json')),xm:JSON.parse(readFileSync(A+'xm_times.json'))};
for(const n of['logo','picb','pic','mask1','mask2','cover','track','ovl','menu','itab'])a[n]=new Uint8Array(gunzipSync(readFileSync(A+n+'.bin.gz')));
const d=new Amb(a).renderTo(1e9);console.log('intro end counter',d.counter);
const m=new Menu(a,d.scr,d.dac,d.counter,i=>console.log('load track',i,'U',m.U)),crcs=[],pal=Buffer.alloc(768);
for(const x of keys.split(',').filter(Boolean)){const[u,sc]=x.split(':');m.ev.push([+u,parseInt(sc,16)]);}
for(let s=0;s<+T;s++){if(process.env.DBG&&m.mode)console.log(s,m.counter);m.run(3*s);for(let i=0;i<768;i++){const v=m.dac[i]&63;pal[i]=(v<<2)|(v>>4);}
  const p=m.pix.subarray(0,m.w*m.h);crcs.push(crc32(pal,crc32(p)));
  if(s%+step===0){const b=Buffer.alloc(p.length+768);b.set(p);b.set(pal,p.length);writeFileSync(`${out}/f${String(s).padStart(5,'0')}.bin`,b);}}
writeFileSync(out+'/crc.json',JSON.stringify(crcs));
