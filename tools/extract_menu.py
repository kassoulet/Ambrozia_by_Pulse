#!/usr/bin/env python3
"""extract_menu.py MEM_CLEAN.bin OUTDIR - menu / info-screen data (static in the unpacked image) into web/assets: menu.bin.gz = 0x19071c..0x22cd10 (name bitmaps 13 x 0x1324, buttons 0x1a2638,
track art atlas 0x1a4138, eye frames 0x1d41f8.., info picture/displacement/mask/tables 0x1edb10..), itab.bin.gz = 0x25abdb..0x25b2db (info palette, sine tables), art table 0x25a554 -> amb.json."""
import sys,gzip,json,struct
mem=open(sys.argv[1],'rb').read(); out=sys.argv[2]
for n,a,b in(('menu',0x19071c,0x22cd10),('itab',0x25abdb,0x25b2db)): open('%s/%s.bin.gz'%(out,n),'wb').write(gzip.compress(mem[a:b],9,mtime=0))
meta=json.load(open(out+'/amb.json')); meta['art']=[list(struct.unpack_from('<4I',mem,0x25a554+16*i)) for i in range(12)]
json.dump(meta,open(out+'/amb.json','w'))
