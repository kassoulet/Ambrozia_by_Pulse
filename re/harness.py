"""harness.py - boot the ORIGINAL AMBROZIA.EXE (via emucore) to its main loop with a virtual clock and grab real 640x480x256 frames.
 usage: python3 harness.py MODULE FRAMES OUTDIR [step]      e.g. harness.py mystyles 600 ~/tmp/claude/g 30   (writes PNG every `step` frames + palette)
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
MENU=os.environ.get('MENU'); RAW=os.environ.get('RAW'); RAWSTEP=int(os.environ.get('RAWSTEP',30))   # RAW=dir: also dump raw index frame + palette + RAM slice, and log script firings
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
    if RAW and MENU is None:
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
    if MENU is not None: print('menu start, counter',E.u32(0x253a94),flush=True); return menu_start()
    print('intro end frame',frames[0],flush=True); frame(); E.mu.emu_stop()
# ---- MENU mode (env MENU="U:sc,U:sc,..." = key script, U in 1/300 s since the menu started, sc = what port 0x60 reads: make code, 0x80|code = break; MENUT = ticks to run) ----
# Time model (no timer ISR needed: MIDAS stop/load does not wait on it; the demo only needs [0x253a94]): U counts 1/300 s.  The 100 Hz tick = every 3 U ([0x253a94]++), a vertical retrace
# (60 Hz) = every 5 U.  The idle poll loop (0x25a265) costs one tick per iteration; 0x25abb2 (wait for retrace) returns at the next multiple of 5.  A frame/sample s = the screen at U=3s.
def menu_start():
    ev=sorted((int(a),int(b,16)) for a,b in (x.split(':') for x in MENU.split(',') if x)); END=int(os.environ.get('MENUT',2000))*3; S=[0,0]   # [U, next event]
    def record(s):
        m13=E.u32(0x253a9c)==2     # state 2 = info screen, VGA mode 13h (320x200 at 0xa0000)
        fb=bytes(E.mu.mem_read(0xa0000,64000)) if m13 else bytes(E.mu.mem_read(E.LFB,640*480)); crcs.append(zlib.crc32(PAL.tobytes(),zlib.crc32(fb)))
        if s%RAWSTEP==0: np.savez_compressed('%s/f%05d.npz'%(RAW,s),idx=np.frombuffer(fb,np.uint8).reshape((200,320) if m13 else (480,640)),pal=PAL)
    def advance(U1):
        for s in range(-(-S[0]//3),-(-U1//3)): record(s)
        E.wr32(0x253a94,E.u32(0x253a94)+U1//3-S[0]//3); S[0]=U1
        while S[1]<len(ev) and ev[S[1]][0]<=U1: E.ports[0x60]=ev[S[1]][1]; S[1]+=1
        if U1>=END: E.mu.emu_stop()
    def vsync(*a): advance((S[0]//5+1)*5); sp=E.ireg('ESP'); E.w('ESP',sp+4); E.mu.reg_write(UC_X86_REG_EIP,E.u32(sp))
    E.mu.hook_add(UC_HOOK_CODE,lambda *a:advance((S[0]//3+1)*3),begin=0x25a265,end=0x25a265)
    E.mu.hook_add(UC_HOOK_CODE,vsync,begin=0x25abb2,end=0x25abb2)
    E.mu.hook_add(UC_HOOK_CODE,lambda *a:print('menu returned: state',E.u32(0x253a9c),'track',E.u32(0x25a25f),'U',S[0],flush=True),begin=0x10180f,end=0x10180f)
    # Esc/S: main falls through to 0x1018a4 (stop module, text mode 3, printf credits, exit).  EXITCAP=file: let it run and write the printf strings (what the user sees in text mode) there
    EXC=os.environ.get('EXITCAP'); cap=[]
    def exit_req(*a):
        print('EXIT requested (Esc/S): state',E.u32(0x253a9c),'U',S[0],flush=True)
        if not EXC: E.mu.emu_stop()
    def printf(*a):
        if E.u32(0x253a9c) in (1,3) and EXC:
            p=E.u32(E.ireg('ESP')+4); b=bytes(E.mu.mem_read(p,256)); cap.append(b[:b.index(0)]); globals()['CAPLOG']=cap
    def final(*a):   # 0x101437: end of the hidden-module path (0x101254) = the only place that prints the credits
        if EXC: E.mu.emu_stop()
    E.mu.hook_add(UC_HOOK_CODE,exit_req,begin=0x1018a4,end=0x1018a4)
    E.mu.hook_add(UC_HOOK_CODE,printf,begin=0x23c710,end=0x23c710)
    E.mu.hook_add(UC_HOOK_CODE,final,begin=0x101437,end=0x101437)
E.mu.hook_add(UC_HOOK_CODE,intro_end,begin=0x101808,end=0x101808)
# ---- ESA mode (env ARGS="ESA" or "fudGe": the hidden command-line path 0x101254, normally unreachable; the tail goes to PSP:80h, see emucore) ----
# Runs to the end of the path (0x101437 = exit call after the credits printf), grabbing the card (mode 13h, 0xa0000 + DAC) the moment 0x27b37b returns (0x1012e2), the file the path writes (c:\xff.xff) and every string printed (printf 0x23c710) = what lands in text mode 3.
if os.environ.get('ARGS') is not None and MENU is None:
    ESAOUT=os.environ.get('ESAOUT',os.path.expanduser('~/tmp/claude/esa')); os.makedirs(ESAOUT,exist_ok=True); pr=[]; E.keybytes+=[0x20]*4   # extra keys for the card's wait-for-key
    def card(*a):
        fb=bytes(E.mu.mem_read(0xa0000,64000)); np.savez_compressed(ESAOUT+'/card.npz',idx=np.frombuffer(fb,np.uint8).reshape(200,320),pal=PAL)
        print('CARD crc',zlib.crc32(PAL.tobytes(),zlib.crc32(fb)),'palette-crc',zlib.crc32(PAL.tobytes()),flush=True)
    tmark=[0]; E.mu.hook_add(UC_HOOK_CODE,lambda *a:tmark.__setitem__(0,len(E.stdout_cap)),begin=0x10134a,end=0x10134a)   # the mode-3 set (clears the screen): what is written after it is the visible text
    def text_mode(b):   # minimal BIOS/DOS CON in 80x25 text mode: CR, LF, BS, BEL, scroll; cp437 cells
        g=[[' ']*80 for _ in range(25)]; r=c=0
        for ch in b.decode('cp437'):
            if ch=='\r': c=0
            elif ch=='\n': r+=1
            elif ch=='\x08': c=max(0,c-1)
            elif ch=='\x07': pass
            else:
                g[r][c]=ch; c+=1
                if c==80: c=0; r+=1
            if r==25: g.pop(0); g.append([' ']*80); r=24
        return [''.join(x) for x in g]
    mark=[0]; E.mu.hook_add(UC_HOOK_CODE,lambda *a:(mark.__setitem__(0,len(E.stdout_cap)),pr.clear()),begin=0x101254,end=0x101254)   # strings printed before the path (VESA check, 'Depacking.') are not credits
    def pf(*a): p=E.u32(E.ireg('ESP')+4); pr.append(bytes(E.mu.mem_read(p,512)).split(b'\0')[0])
    def done(*a):
        open(ESAOUT+'/printf.bin','wb').write(b''.join(pr)); tm=text_mode(b''.join(E.stdout_cap[tmark[0]:])); open(ESAOUT+'/text80x25.txt','w',encoding='utf-8').write('\n'.join(r.rstrip() for r in tm)+'\n'); open(ESAOUT+'/text80x25.bin','wb').write(''.join(tm).encode('cp437'))
        print('text screen: %d bytes via DOS write after mode 3, last used row %d'%(len(b''.join(E.stdout_cap[tmark[0]:])),max([i for i,r in enumerate(tm) if r.strip()]+[0])),flush=True); print('printf calls',len(pr),'written files',{k:len(v) for k,v in E.written.items()},flush=True)
        for k,v in E.written.items(): open(ESAOUT+'/tempfile.bin','wb').write(v)
        E.mu.emu_stop()
    E.mu.hook_add(UC_HOOK_CODE,card,begin=0x1012e2,end=0x1012e2)
    E.mu.hook_add(UC_HOOK_CODE,pf,begin=0x23c710,end=0x23c710)
    E.mu.hook_add(UC_HOOK_CODE,done,begin=0x101437,end=0x101437)
    E.mu.hook_add(UC_HOOK_CODE,lambda *a:print('module OPEN/play 0x23d090 name',E.cstr(E.u32(E.ireg('ESP')+4)),flush=True),begin=0x23d090,end=0x23d090)
E.run(0x242330)
if MENU is not None and os.environ.get('EXITCAP'): open(os.environ['EXITCAP'],'wb').write(b''.join(globals().get('CAPLOG',[]))); print('exit path printed %d strings'%len(globals().get('CAPLOG',[])))
if RAW: json.dump(crcs,open(RAW+'/crc.json','w'))
print('stopped',hex(E.ireg('EIP')),E.tr[-4:])
