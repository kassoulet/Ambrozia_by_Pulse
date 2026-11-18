"""harness.py - boot the ORIGINAL AMBROZIA.EXE (via emucore) to its main loop with a virtual clock and grab real 640x480x256 frames.
 usage: python3 harness.py MODULE FRAMES OUTDIR [step]      e.g. harness.py mystyles 600 /tmp/g 30   (writes PNG every `step` frames + palette)
Virtual time: one main-loop iteration (hook at 0x101505, the kbhit poll) = one vertical retrace = 1/HZ s; the MIDAS vsync callback 0x101010 (inc [0x253a94],
the fade counter) is applied once per frame and MIDASgetPlayStatus (0x23f060) is replaced by a lookup in re/xm_times/<module>.json (sound device 'No Sound').
Run WITHOUT -I (unicorn).  ~3M guest insn/s because every OUT (palette) goes through Python."""
import sys,os,json,bisect,struct
import emucore as E
from unicorn import *; from unicorn.x86_const import *
import numpy as np
HZ=60.0
mod=sys.argv[1]; NF=int(sys.argv[2]); OUT=sys.argv[3]; STEP=int(sys.argv[4]) if len(sys.argv)>4 else 30
XM=json.load(open(E.HERE+'/xm_times/%s.json'%mod)); ROWS=XM['rows']; TIMES=[r[2] for r in ROWS]
os.makedirs(OUT,exist_ok=True)
# pick the module: the program opens the file by name; keep the first request but remember it
E.keybytes[:]=[0,0x50]*12+[13]          # MIDAS config menu: 12 x Down + Enter = 'No Sound'
PAL=np.zeros((256,3),np.uint8); dac=[0,0]
def out(port,val):
    if port==0x3c8: dac[0]=val; dac[1]=0
    elif port==0x3c9:
        PAL[dac[0]&255,dac[1]]=((val&63)<<2)|((val&63)>>4); dac[1]+=1
        if dac[1]==3: dac[1]=0; dac[0]+=1
E.extra_out.append(out)
ST=0x3ff90000; tick=[0]; frames=[0]
def getstatus():
    esp=E.ireg('ESP'); p=E.u32(esp+8); t=tick[0]/HZ
    i=max(0,bisect.bisect_right(TIMES,t)-1); r=ROWS[i]
    E.mu.mem_write(ST,struct.pack('<IIII',r[0],XM['orders'][r[0]],r[1],0)); E.wr32(p,ST); E.w('EAX',1)
    ra=E.u32(esp); E.w('ESP',esp+4); E.mu.reg_write(UC_X86_REG_EIP,ra)
def shot(name):
    fb=np.frombuffer(bytes(E.mu.mem_read(E.LFB,640*480)),dtype=np.uint8).reshape(480,640)
    from PIL import Image
    Image.fromarray(PAL[fb]).save(name)
def frame():
    k=frames[0]; frames[0]+=1
    if k%STEP==0: shot('%s/f%05d.png'%(OUT,k)); print('frame',k,'t=%.2f'%(tick[0]/HZ),'order/row',[hex(E.u32(0x21e70)),E.u32(0x21e7c)],'state',E.u32(0x21e74),flush=True)
    if k>=NF: E.mu.emu_stop(); return
    tick[0]+=1; E.wr32(0x253a94,E.u32(0x253a94)+1)
E.mu.hook_add(UC_HOOK_CODE,lambda *a:getstatus(),begin=0x23f060,end=0x23f060)
E.mu.hook_add(UC_HOOK_CODE,lambda *a:frame(),begin=0x101505,end=0x101505)
E.run(0x242330)
print('stopped',hex(E.ireg('EIP')),E.tr[-4:])
