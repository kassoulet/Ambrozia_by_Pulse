// node tools/dump.mjs OUTDIR [step=10] [last] [crc] : (4th arg: also write OUTDIR/crc.json = crc32 of every frame, same definition as re/harness.py RAW/crc.json)
//    render the port at frames 0,step,.. and write f%05d.bin (307200 indices + 768 RGB palette) for tools/cmp.py
import {readFileSync,writeFileSync,mkdirSync} from 'fs';import {gunzipSync,crc32} from 'zlib';
import {Amb} from '../web/js/demo.js';
const A=new URL('../web/assets/',import.meta.url).pathname,[out,step=10,last0]=process.argv.slice(2);mkdirSync(out,{recursive:true});
const a={meta:JSON.parse(readFileSync(A+'amb.json')),xm:JSON.parse(readFileSync(A+'xm_times.json'))};
for(const n of['logo','picb','pic','mask1','mask2','cover','track','ovl'])a[n]=new Uint8Array(gunzipSync(readFileSync(A+n+'.bin.gz')));
const d=new Amb(a),crcs=[],last=last0||d.last;
const pal=Buffer.alloc(768);
if(process.argv[5]){for(let k=0;k<=+last;k++){d.renderTo(k);for(let i=0;i<768;i++){const v=d.dac[i]&63;pal[i]=(v<<2)|(v>>4);}crcs.push(crc32(pal,crc32(d.scr)));}
  writeFileSync(out+'/crc.json',JSON.stringify(crcs));}
for(let k=0;k<=+last;k+=+step){d.renderTo(k);const b=Buffer.alloc(307200+768);b.set(d.scr);
  for(let i=0;i<768;i++){const v=d.dac[i]&63;b[307200+i]=(v<<2)|(v>>4);}writeFileSync(`${out}/f${String(k).padStart(5,'0')}.bin`,b);}
