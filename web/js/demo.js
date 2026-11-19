// demo.js - Ambrozia (Pulse, 1997) intro as a pure function of the music position.
// Port of the original's scripted main loop (0x101444) and the effect routines it calls (0x254470..0x25a263), step for step; the decoded
// pictures/masks/palettes are cut out of emulator RAM (tools/extract_assets.py).  The state is cumulative (the original draws straight into the
// VESA linear framebuffer), so frame k = the state after loop iteration k, replayed from 0 (cheap: ~4400 iterations) when seeking backwards.
export const W=640,H=480,HZ=100;   // HZ: rate of the original's frame counter [0x253a94] (MIDAS timer, 100000 mHz); the free-running main loop is sampled once per tick, see README
// script table 0x1e5a8: [init,step,order,row]; record n's init runs when the music reaches record n-1's position (record 0: at the first iteration)
const REC=[
['S','fade',0,1],['-','fade',0,30],['U','-',0,60],['P','-',1,0],['R','-',1,32],['R','-',2,0],['R','-',2,32],['R','-',2,48],['R','-',3,0],['R','-',3,32],['R','-',4,0],['R','-',4,32],['R','-',5,0],['F','rc',5,8],['-','fade',5,32],['-','-',6,0],['O1','-',6,8],['O','-',6,13],['O','-',6,16],['O','-',6,22],['O','-',6,28],['O','-',6,60],['O1','-',6,61],['O','-',6,62],['O','-',7,1],['O','-',7,7],['O','-',7,11],['O','-',7,12],['O','-',7,14],['O','-',7,17],['O','-',7,24],['O','-',7,31],['O','-',8,14],['O1','-',8,15],['O','-',8,16],['O','-',8,24],['O','-',8,30],['O','-',8,32],['O','-',8,34],['O2','-',8,36],['O','-',8,40],['O','-',8,44],['O','-',8,48],['O','-',9,14],['O1','-',9,15],['O','-',9,16],['O','-',9,20],['O','-',9,24],['O','-',9,28],['O1','-',9,32],['O','-',9,35],['O','-',9,38],['O','-',9,41],['O','-',10,0],['C','-',10,1],['-','fade',10,16],['-','-',10,20],['END','END',99999,99999]
];
export class Amb{
  // a={logo,picb,pic,mask1,mask2,cover,track,ovl:Uint8Array, meta:amb.json, xm:{rows:[[order,row,t]..]}}
  constructor(a){this.a=a;this.times=a.xm.rows.map(r=>r[2]);this.sched();this.scr=new Uint8Array(W*H);this.dac=new Uint8Array(768);
    for(const n of['base','tgt','lo','hi'])this[n]=new Uint8Array(768);this.reset();}
  reset(){const{meta}=this.a;this.scr.fill(0);this.dac.fill(0);for(const n of['base','tgt','lo','hi'])this[n].fill(0);
    this.p312=this.a.logo;this.mask=this.a.mask1;this.counter=0;this.idx=0;this.ee0=meta.ee0;this.ee4=meta.ee4;this.rc=meta.rc;this.k=-1;}
  pos(k){const t=k/HZ,T=this.times;let lo=0,hi=T.length;while(lo<hi){const m=(lo+hi)>>1;if(T[m]<=t)lo=m+1;else hi=m;}   // bisect_right
    const r=this.a.xm.rows[Math.max(0,lo-1)];return[r[0],r[1]];}
  delta(){for(let i=0;i<768;i++){const ax=((this.tgt[i]<<8)-(this.base[i]<<8))<<16>>16,q=Math.trunc(ax/64);   // 0x259fd2: 16-bit idiv by 64
    this.hi[i]=(q>>8)&255;this.lo[i]=q&255;}}
  fade(){const c=Math.min(this.counter,64);for(let i=0;i<768;i++){const p=(((this.hi[i]<<8)|this.lo[i])*c)&0xffff;this.dac[i]=((p>>8)+this.base[i])&255;}}   // 0x25a017
  init(id){const a=this.a,S=this.scr;switch(id){
    case'S':this.dac.fill(0);S.set(a.logo);this.tgt.set(a.meta.pal_pic);this.base.fill(0);this.delta();this.counter=0;break;
    case'U':this.p312=a.picb;break;
    case'P':this.dac.set(a.meta.pal_rec3);break;
    case'R':{const rc=this.rc,k=(rc>>4)&255,[x0,y0,w,h]=a.meta.rects[(rc-16)>>4];   // 0x258f58: piece k of the picture
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=(y0+y)*W+x0+x;if(this.mask[p]===k)S[p]=a.pic[p];}this.rc+=16;break;}
    case'F':S.set(this.p312.subarray(0x1cc00,0x1cc00+0xff00),0x1cc00);this.mask=a.mask2;this.tgt.set(a.meta.pal_pic);this.base.fill(0x39);this.delta();break;
    case'O1':this.ee4=1;this.ee0++;this.outline();break;
    case'O2':this.ee4=2;this.ee0++;this.outline();break;
    case'O':this.outline();break;
    case'C':{this.tgt.fill(0x39);this.dac.set(this.tgt);this.base.fill(0x39);this.tgt.set(a.meta.pal_cover);this.delta();   // 0x25a144
      S.set(a.cover);for(let y=0;y<105;y++)S.set(a.track.subarray(y*140,y*140+140),0x3a3f2+y*W);
      let d=0x253da;for(let y=0;y<40;y++,d+=W){const s=0x741b+y*0x19a,e=0x21c85+y*0x19a;for(let x=0;x<203;x++)S[d+x]=a.ovl[s+x]?0:a.ovl[e+x];}
      for(let y=0;y<28;y++,d+=W){const s=0x2cfe5+y*0x19a;for(let x=0;x<203;x++)S[d+x]=a.ovl[s+x];}
      this.counter=0;break;}
  }}
  outline(){const S=this.scr,m=this.mask,id=this.ee4;let e=this.a.meta.rows[this.ee0]*W;   // 0x258f01: 34 rows from rows[ee0]; id edge pixel = 0xff + black shadow
    for(let n=0;n<0x5500;n++,e++){const v=m[e];if(v!==0&&v===id){S[e+1]=S[e+2]=S[e+3]=S[e+4]=0;S[e+W]=S[e+W+1]=S[e+W+2]=S[e+W+3]=0;S[e]=255;}}
    this.ee4=(this.ee4+1)&255;}
  // 0x101444 record logic for every tick: [record index after the tick, init fired]; the loop ends when the terminator record is reached
  sched(){let idx=0;const s=this.s=[];for(let k=0;;k++){const[o,r]=this.pos(k);let fire=k===0;
      if(o>REC[idx][2]){idx++;fire=true;}
      if(o===REC[idx][2]&&r>=REC[idx][3]){idx++;fire=true;}
      s.push([idx,fire]);if(REC[idx][0]==='END')break;}this.last=s.length-1;}
  iter(k){const[idx,fire]=this.s[k];this.idx=idx;const R=REC[idx];if(fire&&R[0]!=='END')this.init(R[0]);
    if(R[1]==='fade')this.fade();else if(R[1]==='rc')this.counter=0;
    this.counter++;}                                                    // vsync callback (0x101010: inc [0x253a94]) after the frame
  // state after iteration k (k clamped to the last tick of the scripted loop, this.last; after it the original shows its interactive menu, which is not ported)
  renderTo(k){k=Math.max(0,Math.min(this.last,k));if(k<this.k)this.reset();while(this.k<k)this.iter(++this.k);return this;}
  // RGBA for a canvas ImageData (6-bit DAC -> 8 bit like the harness: (v<<2)|(v>>4))
  rgba(out){const d=this.dac,S=this.scr,P=new Uint32Array(256);for(let i=0;i<256;i++){const c=j=>{const v=d[i*3+j]&63;return(v<<2)|(v>>4);};P[i]=0xff000000|(c(2)<<16)|(c(1)<<8)|c(0);}
    const o=new Uint32Array(out.buffer,out.byteOffset,W*H);for(let i=0;i<W*H;i++)o[i]=P[S[i]];return out;}
}
