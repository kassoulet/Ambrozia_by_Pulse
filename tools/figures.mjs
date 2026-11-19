// node tools/figures.mjs OUTDIR : raw index+palette dumps of the screens used by figures/ (track screens, info effects, eye frames); tools/figures.py turns them into PNGs.
import {readFileSync,writeFileSync,mkdirSync} from 'fs';import {gunzipSync} from 'zlib';
import {Amb} from '../web/js/demo.js';import {Menu} from '../web/js/menu.js';
const A=new URL('../web/assets/',import.meta.url).pathname,out=process.argv[2];mkdirSync(out,{recursive:true});
const a={meta:JSON.parse(readFileSync(A+'amb.json')),xm:JSON.parse(readFileSync(A+'xm_times.json'))};
for(const n of['logo','picb','pic','mask1','mask2','cover','track','ovl','menu','itab'])a[n]=new Uint8Array(gunzipSync(readFileSync(A+n+'.bin.gz')));
const fresh=()=>{const d=new Amb(a).renderTo(1e9);return new Menu(a,d.scr,d.dac,d.counter);};
const dump=(n,m)=>{const p=m.pix.subarray(0,m.w*m.h),b=Buffer.alloc(p.length+768);b.set(p);for(let i=0;i<768;i++)b[p.length+i]=m.dac[i];writeFileSync(`${out}/${n}.bin`,b);};
for(let i=0;i<12;i++){const m=fresh();m.select(i);m.run(10);dump('track'+String(i).padStart(2,'0'),m);}
{const m=fresh();m.key(0x39,3);m.key(0xb9,9);let U=12;for(let e=0;e<4;e++){while(!m.mode||m.counter<800*e+400){U+=3;m.run(U);}dump('info'+e,m);}}
{const m=fresh(),w=Buffer.alloc(67*43*8+768);for(let n=0;n<8;n++){m.eye(n);for(let y=0;y<43;y++)for(let x=0;x<67;x++)w[n*67*43+y*67+x]=m.scr[0x19b13+y*640+x];}w.set(m.dac,67*43*8);writeFileSync(out+'/eye.bin',w);}
