#!/usr/bin/env python3
"""extract_extra.py MEM_CLEAN.bin OUTDIR - the parts of AMBROZIA.EXE that only show after the track menu:
 * the hidden 'happy end' module (0x25b2db, 0x1fda0 bytes, played by the undocumented switches `ESA` / `fudGe`) -> OUTDIR/music/happy-end.xm
 * its 320x200 end card (picture 0x22cd10, palette 0x27b07b, shown by 0x27b37b in mode 13h) -> happy.bin.gz (64000 indices + 768 DAC bytes)
 * the exit credits (printf strings 0x1d25c..0x1d5d0, printed in text mode 3 after Esc / S) + the VGA 8x16 glyphs they need -> extra.json
The glyphs come from the Linux console font FullCyrSlav-VGA16 (a copy of the VGA BIOS font; the EXE has no font of its own in text mode)."""
import sys,gzip,json,struct
mem=open(sys.argv[1],'rb').read(); out=sys.argv[2]; xmdir=sys.argv[3] if len(sys.argv)>3 else '..'   # xmdir = where the original *.XM are (module titles)
open(out+'/music/happy-end.xm','wb').write(mem[0x25b2db:0x25b2db+0x1fda0])
open(out+'/happy.bin.gz','wb').write(gzip.compress(mem[0x22cd10:0x22cd10+64000]+mem[0x27b07b:0x27b07b+768],9,mtime=0))
calls=[0x1d25c,0x1d298,0x1d2d8,0x1d318,0x1d358,0x1d398,0x1d3d8,0x1d418,0x1d458,0x1d498,0x1d4d8,0x1d518,0x1d51c,0x1d518,0x1d558,0x1d594,0x1d5d0]   # order of the printf calls in 0x101358..0x101435
text=''.join(mem[a:mem.index(b'\0',a)].decode('cp437') for a in calls)
f=gzip.open('/usr/share/consolefonts/FullCyrSlav-VGA16.psf.gz').read(); assert f[:2]==b'\x36\x04' and f[2]&2
n=512 if f[2]&1 else 256; g=[f[4+16*i:20+16*i] for i in range(n)]; p=4+n*16; uni={}
for i in range(n):
    while True:
        u=struct.unpack_from('<H',f,p)[0]; p+=2
        if u==0xffff: break
        if u!=0xfffe and chr(u) not in uni: uni[chr(u)]=g[i]
names=[mem[a:mem.index(b'\0',a)].decode() for a in struct.unpack_from('<12I',mem,0x1e570)]   # track table of the menu (file names)
titles=[open('%s/%s'%(xmdir,n.upper()),'rb').read(37)[17:37].decode('latin1').strip() for n in names]
json.dump({'names':names,'titles':titles,'text':text,'font':{c:uni[c].hex() for c in sorted(set(text)-{'\n'})}},open(out+'/extra.json','w'),ensure_ascii=False)
