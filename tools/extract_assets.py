#!/usr/bin/env python3
"""extract_assets.py MEM_CLEAN.bin RAWDIR OUTDIR - cut the decoded pictures / masks / palettes out of emulator RAM into web/assets.
MEM_CLEAN = re/unpack_clean.py dump (static data: cover, track bitmaps, overlay); RAWDIR = harness.py RAW=dir snapshots (m%05d.bin = RAM 0x250000..0x3a0000, zlib).
Everything the intro draws comes from these blobs (the original unpacks them with the 0x2544b7 arithmetic coder, not ported)."""
import sys,zlib,json,struct,gzip,os
mem=open(sys.argv[1],'rb').read(); raw=sys.argv[2]; out=sys.argv[3]; os.makedirs(out,exist_ok=True)
def snap(k): return zlib.decompress(open('%s/m%05d.bin'%(raw,k),'rb').read())
B=0x250000; PIC=640*480
def cut(m,a,n): return m[a-B:a-B+n]
s0,s200,s2110=snap(0),snap(200),snap(2110)
blobs={
 'logo':cut(s0,0x312000,PIC),        # screen at rec0 (frame 0..): 0x312000 as loaded by main
 'picb':cut(s200,0x312000,PIC),      # 0x312000 after rec2 unpack (0x133f54): rows 180.. copied by rec13
 'pic':cut(s0,0x2c7000,PIC),         # 0x2c7000: the puzzle picture revealed piece by piece
 'mask1':cut(s0,0x27c000,PIC),       # piece id per pixel (reveal)
 'mask2':cut(s2110,0x27c000,PIC),    # piece id per pixel (outline flashes), unpacked by rec13 (0x13e8ac)
 'cover':mem[0x14571c:0x14571c+PIC], # final full-screen picture (raw in the EXE)
 'track':b'',   # filled below
 'ovl':mem[0x1a4138:0x1a4138+0x30000],
}
# the cover routine (0x25a1a0) copies 105 rows x 140 bytes from 0x19071c+0xac44 (= 9 * 0x1324, the mystyles entry of the track-name table)
blobs['track']=mem[0x19071c+0xac44:0x19071c+0xac44+140*105]
for n,b in blobs.items(): open('%s/%s.bin.gz'%(out,n),'wb').write(gzip.compress(b,9,mtime=0))
u=lambda m,a,n:list(struct.unpack_from('<%dI'%n,m,a-B))
meta=dict(
 pal_pic=list(cut(s0,0x253da0,768)), pal_cover=list(cut(s0,0x253aa0,768)), pal_rec3=list(cut(s0,0x2540a0,768)),
 rects=[u(s0,0x258fd7+16*i,4) for i in range(9)], rows=u(s0,0x258ec8,6), ee4=s0[0x258ee4-B], ee0=struct.unpack_from('<i',s0,0x258ee0-B)[0], rc=u(s0,0x258fd3,1)[0])
meta['pal_pic_eq_rec3']=meta['pal_pic']==meta['pal_rec3']
json.dump(meta,open('%s/amb.json'%out,'w'))
print({k:len(v) for k,v in blobs.items()},{k:v for k,v in meta.items() if k not in('pal_pic','pal_cover','pal_rec3')})
