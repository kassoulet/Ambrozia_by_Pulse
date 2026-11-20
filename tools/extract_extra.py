#!/usr/bin/env python3
"""extract_extra.py MEM_CLEAN.bin OUTDIR - the parts of AMBROZIA.EXE that only show after the track menu:
 * the hidden 'happy end' module (0x25b2db, 0x1fda0 bytes, played by the undocumented switches `ESA` / `fudGe`) -> OUTDIR/music/happy-end.xm
 * its 320x200 end card (picture 0x22cd10, palette 0x27b07b, shown by 0x27b37b in mode 13h) -> happy.bin.gz (64000 indices + 768 DAC bytes)
 * the exit credits (printf strings 0x1d25c..0x1d5d0, printed in text mode 3 at the end of the hidden path only) + the VGA 8x16 glyphs they need -> extra.json
The glyphs come from re/vgafont16.bin = the IBM VGA ROM 8x16 font table as shipped inside DOSBox (INT10_font_16, dumped from /usr/bin/dosbox); the EXE has no font of its own in text mode."""
import sys,gzip,json,struct
mem=open(sys.argv[1],'rb').read(); out=sys.argv[2]; xmdir=sys.argv[3] if len(sys.argv)>3 else '..'   # xmdir = where the original *.XM are (module titles)
open(out+'/music/happy-end.xm','wb').write(mem[0x25b2db:0x25b2db+0x1fda0])
open(out+'/happy.bin.gz','wb').write(gzip.compress(mem[0x22cd10:0x22cd10+64000]+mem[0x27b07b:0x27b07b+768],9,mtime=0))
calls=[0x1d25c,0x1d298,0x1d2d8,0x1d318,0x1d358,0x1d398,0x1d3d8,0x1d418,0x1d458,0x1d498,0x1d4d8,0x1d518,0x1d51c,0x1d518,0x1d558,0x1d594,0x1d5d0]   # order of the printf calls in 0x101358..0x101435
text=''.join(mem[a:mem.index(b'\0',a)].decode('cp437') for a in calls)
F=open(__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/../re/vgafont16.bin','rb').read(); assert len(F)==4096 and F[0x41*16:0x41*16+16].hex()==bytes.fromhex('000010386cc6c6fec6c6c6c600000000').hex()
def glyph(ch):   # 9x16 text-mode cell as the VGA draws it: 9 bits per row (bit 8 = leftmost), 9th column = 8th column for C0h..DFh (line/block graphics), blank otherwise
    c=ch.encode('cp437')[0]; return ''.join('%03x'%((F[c*16+r]<<1)|((F[c*16+r]&1) if 0xc0<=c<=0xdf else 0)) for r in range(16))
names=[mem[a:mem.index(b'\0',a)].decode() for a in struct.unpack_from('<12I',mem,0x1e570)]   # track table of the menu (file names)
titles=[open('%s/%s'%(xmdir,n.upper()),'rb').read(37)[17:37].decode('latin1').strip() for n in names]
json.dump({'names':names,'titles':titles,'text':text,'font':{c:glyph(c) for c in sorted(set(text)-{'\n'})}},open(out+'/extra.json','w'),ensure_ascii=False)
