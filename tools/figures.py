#!/usr/bin/env python3
"""figures.py DUMPDIR MEM_CLEAN.bin OUTDIR(figures) - PNGs for the write-ups from tools/figures.mjs dumps (+ exit text / hidden end card from web/assets)."""
import sys,os,gzip,json
from PIL import Image
d,mem,out=sys.argv[1:4]; os.makedirs(out,exist_ok=True)
def rgb(p): return [((v&63)<<2)|((v&63)>>4) for v in p]
def img(b,w,h):
    im=Image.frombytes('P',(w,h),bytes(b[:w*h])); im.putpalette(rgb(b[w*h:w*h+768])); return im.convert('RGB')
tr=[img(open('%s/track%02d.bin'%(d,i),'rb').read(),640,480).resize((320,240),Image.LANCZOS) for i in range(12)]
s=Image.new('RGB',(320*4,240*3))
for i,t in enumerate(tr): s.paste(t,((i%4)*320,(i//4)*240))
s.save(out+'/tracks_sheet.png')
inf=[img(open('%s/info%d.bin'%(d,e),'rb').read(),320,200).resize((640,480),Image.NEAREST) for e in range(4)]
s=Image.new('RGB',(640*2,480*2))
for e,t in enumerate(inf): s.paste(t,((e%2)*640,(e//2)*480))
s.resize((960,720),Image.LANCZOS).save(out+'/info_effects.png')
b=open(d+'/eye.bin','rb').read(); pal=b[67*43*8:]
s=Image.new('RGB',(67*8*3,43*3))
for n in range(8):
    im=Image.frombytes('P',(67,43),b[n*67*43:(n+1)*67*43]); im.putpalette(rgb(pal)); s.paste(im.convert('RGB').resize((201,129),Image.NEAREST),(n*201,0))
s.save(out+'/eye_frames.png')
m=open(mem,'rb').read(0x300000)
Image.frombytes('P',(320,200),m[0x22cd10:0x22cd10+64000]).convert('P').save(out+'/_t.png')
h=Image.frombytes('P',(320,200),m[0x22cd10:0x22cd10+64000]); h.putpalette(rgb(m[0x27b07b:0x27b07b+768])); h.convert('RGB').resize((640,480),Image.NEAREST).save(out+'/happy_card.png'); os.remove(out+'/_t.png')
ex=json.load(open('../web/assets/extra.json')) if os.path.exists('../web/assets/extra.json') else json.load(open('web/assets/extra.json'))
t=Image.new('RGB',(720,400)); px=t.load()
for y,l in enumerate(ex['text'].split('\n')[:25]):
    for x,c in enumerate(l[:80]):
        g=ex['font'].get(c)
        if g:
            for r in range(16):
                v=int(g[r*3:r*3+3],16)
                for k in range(9):
                    if v&(256>>k): px[x*9+k,y*16+r]=(170,170,170)
t.resize((720,540),Image.NEAREST).save(out+'/exit_screen.png')   # 720x400 text mode shown at 4:3
