// menu.js - Ambrozia's interactive track menu + info screen (original: main 0x101808 / menu loop 0x25a263, handlers 0x25a2be..0x25a72e, info 0x25a2e6, effects 0x25a9b0..0x25ab31).
// The original is blocking code (a poll loop on port 0x60, animations that wait for the vertical retrace), so it is ported as a generator: `yield 'p'` = one iteration of the
// idle poll loop (costs one 100 Hz tick), `yield 'v'` = call of 0x25abb2 (wait for the end of the next retrace, 60 Hz).  Time U counts 1/300 s: tick = 3 U, retrace = 5 U (the model of re/harness.py MENU mode).
// The state at time U = every action that happened at a wake-up <= U, drawn straight into the 640x480 screen (like the original into the VESA linear framebuffer).
const W=640,BASE=0x19071c,M=a=>a-BASE;
export class Menu{
  // a={menu,itab:Uint8Array, meta}, scr/dac/counter = state of the intro at its end (Amb), onEnter(idx) = the host loads+plays that module
  constructor(a,scr,dac,counter,onEnter=()=>{},onQuit=()=>{}){this.onQuit=onQuit;this.a=a;this.m=a.menu;this.scr=Uint8Array.from(scr);this.dac=Uint8Array.from(dac);this.counter=counter;this.onEnter=onEnter;
    this.idx=9;this.mode=0;this.U=0;this.p60=0;this.ev=[];this.saved=null;this.b13=new Uint8Array(64000);this.a13=new Uint8Array(64000);   // saved = 0x312000, b13 = 0x2c7000, a13 = 0xa0000
    this.g=this.main();this.wake=this.next(this.g.next().value);}
  next(k){return k==='p'?(Math.floor(this.U/3)+1)*3:(Math.floor(this.U/5)+1)*5;}
  key(sc,U=this.U){this.ev.push([U,sc]);}                         // what port 0x60 will read from now on (make code, 0x80|code = release)
  // advance the clock to U1 (>= current): wake the generator at each boundary it waits for; the 100 Hz ISR increments the counter [0x253a94] every tick
  run(U1){if(this.quit)return this;while(this.wake<=U1){const U=this.wake;this.counter+=Math.floor(U/3)-Math.floor(this.U/3);this.U=U;
      while(this.ev.length&&this.ev[0][0]<=U)this.p60=this.ev.shift()[1];{const k=this.g.next().value;this.wake=this.quit?Infinity:this.next(k);}}
    this.counter+=Math.floor(U1/3)-Math.floor(this.U/3);this.U=U1;return this;}
  *main(){for(;;){const st=yield* this.loop();
      if(st===0){this.onEnter(this.idx);this.art();}          // 0x101817: stop + load + play module idx, then 0x25a614 draws the track art
      else if(st===2)yield* this.info();                      // state 2
      else{this.quit=true;this.wake=Infinity;this.onQuit(st);return;}}}   // state 1 (Esc) / 3 (S): main stops the module, restores text mode, prints the credits (web: exit screen)
  *loop(){for(;;){yield 'p';const al=this.p60;
      if(al===2||this.counter>=0x4d2){if(this.counter&1)yield* this.blink();yield* this.blink();this.counter=0;}   // 0x2543fa: key '1' or idle 12.34 s -> blink animation
      // 0x2543b0 (0x25a76b/0x25a7b4 on [0x253a98]) never runs: nothing in the program writes [0x253a98] (it stays 0), see NOTES.md
      if(al===0x48)yield* this.scroll(-1);else if(al===0x50)yield* this.scroll(1);
      else if(al===0x1c)return 0;                             // Enter
      else if(al===0x39||al===0x3b||al===0x0e){this.saved=Uint8Array.from(this.scr);this.mode=1;return 2;}   // Space/F1/Backspace: save screen, mode 13h
      else if(al===1)return 1;else if(al===0x13)return 3;}}   // Esc / S: quit to DOS
  // 0x25a45b (up) / 0x25a359 (down): press the arrow, wait for the release of Up, scroll the 140x105 name window 35 rows through the table (one retrace per step), release the arrow
  *scroll(dir){const S=this.scr,m=this.m,up=dir<0;
    this.btn(up?0x3834d:0x3fb4d,M(0x1a2638)+(up?0:0xd80),36);
    do yield 'v';while(this.p60===0x48);   // 'cmp al,0x48; jz' in both routines: waits for the release of Up (the Down routine checks the Up key too, so it never waits)
    if(up&&this.idx===0)this.idx=12;
    let s=M(0x19071c)+this.idx*0x1324+(up?-0x8c:0x8c);this.counter=0;
    for(let n=0x23;n>0;n--){yield 'v';                         // [0x2543a0]=1 (default): wait for the retrace every step
      for(let y=0;y<105;y++)S.set(m.subarray(s+y*140,s+y*140+140),0x3a3f2+y*W);
      s+=up?-0x8c:0x8c;}
    this.btn(up?0x3834d:0x3fb4d,M(0x1a2638)+(up?0x25:0xda5),35);
    if(up)this.idx--;else{if(this.idx===0xb)this.idx=-1;this.idx++;}}
  // web only (track list / deep link): jump straight to track i = leave the info screen, drop a running animation, release both arrows, show window + art of i (no scroll animation)
  select(i){if(this.quit)return;if(this.mode){this.mode=0;this.dac.set(this.a.meta.pal_cover);this.scr.set(this.saved);}
    this.btn(0x3834d,M(0x1a2638)+0x25,35);this.btn(0x3fb4d,M(0x1a2638)+0xda5,35);this.g=this.main();this.wake=this.next(this.g.next().value);this.p60=0;this.ev.length=0;
    this.idx=i;for(let y=0;y<105;y++)this.scr.set(this.m.subarray(M(0x19071c)+i*0x1324+y*140,M(0x19071c)+i*0x1324+y*140+140),0x3a3f2+y*W);this.art();}
  btn(d,s,w){for(let y=0;y<48;y++)this.scr.set(this.m.subarray(s+y*72,s+y*72+w),d+y*W);}
  // 0x25a72e: eye animation 0x25a854: frames 0..6 up, 7..0 down, one retrace each (67x43 pixels at 0x19b13)
  *blink(){for(let n=0;n<7;n++){this.eye(n);yield 'v';}for(let n=7;n>=0;n--){this.eye(n);yield 'v';}}
  eye(n){const s=M(0x1d41f8)+n*0x131b;for(let y=0;y<43;y++)this.scr.set(this.m.subarray(s+y*67,s+y*67+67),0x19b13+y*W);}
  // 0x25a614: art of the selected track from the atlas 0x1a4138 (rows of 0x19a bytes): table 0x25a554 {row, col, layer, -}
  art(){const t=this.a.meta.art[this.idx],S=this.scr,m=this.m,A=M(0x1a4138);
    if(this.idx===0){for(let y=0;y<72;y++)S.set(m.subarray(A+y*0x19a,A+y*0x19a+203),0x2515a+y*W);return;}
    const o=A+t[0]*0x7350+t[1],l=A+(t[2]?0x28fd5:0x21c85);
    for(let y=0;y<40;y++)for(let x=0;x<203;x++)S[0x253da+y*W+x]=m[o+y*0x19a+x]?0:m[l+y*0x19a+x];
    const b=A+(t[2]?0x2cfe5:0x25c95);for(let y=0;y<28;y++)S.set(m.subarray(b+y*0x19a,b+y*0x19a+203),0x253da+(40+y)*W);}
  // 0x25a2e6 info screen (mode 13h): every frame palette 0x25abdb, effect picked by counter/800 into 0x2c7000, retrace, copy to 0xa0000; Esc = back to the saved screen
  *info(){const it=this.a.itab;this.a13.fill(0);   // int 10h mode set clears video memory
    for(;;){for(let i=0;i<768;i++)this.dac[i]=it[i]&63;
      for(;;){const e=Math.floor(this.counter/800);if(e<4){this.fx(e,(this.counter>>1)&255);break;}this.counter=0;}
      yield 'v';this.a13.set(this.b13);if(this.p60===1)break;}
    this.mode=0;this.dac.set(this.a.meta.pal_cover);this.scr.set(this.saved);}
  // 0x25a9b0 / 0x25aa33 / 0x25aab5 / 0x25ab31: picture 0x1edb10 (256x256) looked up through per-pixel displacement words 0x1fdb10 plus sine-like tables; pixels with mask 0x21cf10 != 0 are copied
  fx(e,c){const m=this.m,t=this.a.itab,o=this.b13,tex=M(0x1edb10),dsp=M(0x1fdb10),msk=M(0x21cf10),A=M(0x22c910),B=M(0x22cb10),T0=0x300,T1=0x500;
    for(let s=0;s<64000;s++){if(m[msk+s]){o[s]=m[msk+s];continue;}
      let bl=m[dsp+2*s],bh=m[dsp+2*s+1];
      if(e===0){bh=(bh+t[T1+bh+c])&255;bl=(bl+t[T1+bl+c])&255;}
      else if(e===1){bl=(bl+t[T1+((bl+0x40)&255)])&255;bl=(bl+c)&255;bh=(bh+m[B+bl+c])&255;bh=(bh+c)&255;}
      else if(e===2){bh=(bh+m[A+bh+c])&255;bl=(bl+m[B+bl+c])&255;}
      else{bl=(bl+t[T1+bl+c])&255;bh=(bh+t[T0+((t[T1+c]+bh)&255)])&255;}
      o[s]=m[tex+(bh<<8|bl)];}}
  // current picture: index buffer + size
  get w(){return this.mode?320:640;}get h(){return this.mode?200:480;}get pix(){return this.mode?this.a13:this.scr;}
}
