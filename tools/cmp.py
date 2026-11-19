#!/usr/bin/env python3
"""cmp.py MINE_DIR GOLD_DIR [OUT.png]: compare tools/dump.mjs frames (f*.bin) with the harness golden frames (RAW=dir f*.npz, from re/harness.py).
Prints per frame: pixels whose displayed RGB differs, and palette entries that differ; summary at the end. PNG = first differing frames (port | golden)."""
import sys,glob,os
import numpy as np
from PIL import Image
m,g=sys.argv[1:3]; out=sys.argv[3] if len(sys.argv)>3 else None
bad=0;n=0;tiles=[];worst=0
for f in sorted(glob.glob(m+'/f*.bin')):
    b=np.fromfile(f,np.uint8); idx=b[:-768]; pal=b[-768:].reshape(256,3)   # size-768 = 640x480 or 320x200 (info screen)
    z=np.load(g+'/'+os.path.basename(f)[:-4]+'.npz'); gi=z['idx'].reshape(-1); gp=z['pal']
    A=pal[idx]; B=gp[gi]
    if A.shape!=B.shape: print(os.path.basename(f),'SIZE differs'); bad+=1; n+=1; continue
    nd=int((A!=B).any(axis=1).sum()); npal=int((pal!=gp).any(axis=1).sum()); n+=1
    if nd: bad+=1; worst=max(worst,nd); print(os.path.basename(f),'diff px',nd,'pal entries',npal)
    if nd and out and len(tiles)<6:
        t=np.concatenate([A.reshape(-1,640 if len(A)==307200 else 320,3),B.reshape(-1,640 if len(A)==307200 else 320,3)],1); tiles.append(Image.fromarray(t).resize((640,240)))
print('%d frames compared, %d differ (worst %d px)'%(n,bad,worst))
if out and tiles:
    sh=Image.new('RGB',(640,240*len(tiles)))
    for i,t in enumerate(tiles): sh.paste(t,(0,240*i))
    sh.save(out)
