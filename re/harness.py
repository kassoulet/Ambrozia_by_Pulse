"""harness.py - boot the ORIGINAL AMBROZIA.EXE (via emucore) to its main loop with a virtual clock and grab real 640x480x256 frames.
 usage: python3 harness.py MODULE FRAMES OUTDIR [step]      e.g. harness.py mystyles 600 /tmp/g 30   (writes PNG every `step` frames + palette)
Virtual time: one main-loop iteration (hook at 0x101505, the kbhit poll) = one tick of the demo's frame counter = 1/HZ s (HZ=100: MIDASsetTimerCallbacks(100000 mHz, displayRate=0), was assumed 60 = retrace in the first version); the MIDAS vsync callback 0x101010 (inc [0x253a94],
the fade counter) is applied once per frame and MIDASgetPlayStatus (0x23f060) is replaced by a lookup in re/xm_times/<module>.json (sound device 'No Sound').
Env: HZ (default 100), RAW=dir [RAWSTEP=n] -> every n-th frame as f%05d.npz (index buffer + palette) and m%05d.bin (RAM 0x250000-0x3a0000), crc.json (crc32 of every frame), FIRE lines = script record init calls; AMB_MEM=unpacked image.
Run WITHOUT -I (unicorn).  ~3M guest insn/s because every OUT (palette) goes through Python."""
import sys,os,json,bisect,struct,zlib
crcs=[]
import emucore as E
from unicorn import *; from unicorn.x86_const import *
import numpy as np
HZ=float(os.environ.get('HZ',100))    # tick rate of the demo's counter [0x253a94]: MIDASsetTimerCallbacks(100000 mHz, displayRate=0,...) = 100 Hz (see README; the first notes assumed 60)
RAW=os.environ.get('RAW'); RAWSTEP=int(os.environ.get('RAWSTEP',30))   # RAW=dir: also dump raw index frame + palette + RAM slice, and log script firings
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
    if RAW:
        fb=bytes(E.mu.mem_read(E.LFB,640*480)); crcs.append(zlib.crc32(PAL.tobytes(),zlib.crc32(fb)))
        if k%RAWSTEP==0:
            np.savez_compressed('%s/f%05d.npz'%(RAW,k),idx=np.frombuffer(fb,np.uint8).reshape(480,640),pal=PAL)
            open('%s/m%05d.bin'%(RAW,k),'wb').write(zlib.compress(bytes(E.mu.mem_read(0x250000,0x150000)),1))
    if k%STEP==0: shot('%s/f%05d.png'%(OUT,k)); print('frame',k,'t=%.2f'%(tick[0]/HZ),'order/row',[hex(E.u32(0x21e70)),E.u32(0x21e7c)],'state',E.u32(0x21e74),flush=True)
    if k>=NF: E.mu.emu_stop(); return
    tick[0]+=1; E.wr32(0x253a94,E.u32(0x253a94)+1)
E.mu.hook_add(UC_HOOK_CODE,lambda *a:getstatus(),begin=0x23f060,end=0x23f060)
E.mu.hook_add(UC_HOOK_CODE,lambda *a:frame(),begin=0x101505,end=0x101505)
if RAW:
    os.makedirs(RAW,exist_ok=True)
    E.mu.hook_add(UC_HOOK_CODE,lambda *a:print('FIRE rec',E.u32(0x21e74),'frame',frames[0],'init',hex(E.u32(E.u32(0x21e74)*16+0x1e5a8)),flush=True),begin=0x1014f1,end=0x1014f1)
def intro_end(*a):   # the scripted main loop returned: the interactive track menu starts here
    print('intro end frame',frames[0],flush=True); frame(); E.mu.emu_stop()
E.mu.hook_add(UC_HOOK_CODE,intro_end,begin=0x101808,end=0x101808)
E.run(0x242330)
if RAW: json.dump(crcs,open(RAW+'/crc.json','w'))
print('stopped',hex(E.ireg('EIP')),E.tr[-4:])
