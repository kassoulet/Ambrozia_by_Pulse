# AMBROZIA - asm snippets

From the unpacked `AMBROZIA.EXE` (Watcom 32-bit, PMODE/W; `re/mem_clean.bin`, addresses are real). Disassembled with ndisasm.

## 1. Info-screen displacement effect (0x25a9b0)
```
25a9f0 cmp byte [esi+0x21cf10],0     ; mask: nonzero = fixed pixel
25a9f7 jnz  25aa23
25a9f9 mov  bx,[esi*2+0x1fdb10]      ; bl,bh = base (u,v) in the 256x256 texture
25aa01 mov  al,bh
25aa03 add  bh,[eax+ecx+0x25b0db]    ; v += sine[v + phase]
25aa0a mov  al,bl
25aa0c add  bl,[eax+ecx+0x25b0db]    ; u += sine[u + phase]
25aa13 mov  al,[ebx+0x1edb10]        ; texel
25aa19 mov  [edi+esi],al             ; 320x200 destination
```
Per pixel: one precomputed (u,v) word, two sine lookups indexed by the coordinate plus the animation phase `c=(counter>>1)&255`, one texture fetch. No multiplications, 64000 pixels per frame. The other three variants (0x25aa33, 0x25aab5, 0x25ab31) only change which tables are added to which coordinate (0x22c910/0x22cb10 tables, a +0x40 quarter-wave offset). The mask test keeps the logo untouched at the cost of one compare per pixel. (ndisasm shows `shr eax,0`; the real byte is `d1 e8` = shift by 1.)

## 2. Palette fade (0x25a017 + delta 0x259fd2)
Delta per channel = (target-base)*256/64 as a 16-bit idiv, kept as hi/lo bytes; each step does a 16-bit imul by `min(counter,64)` then `>>8` and an 8-bit add to the base. Reproducing the 16-bit wraparound is what makes the intro bit-exact.

## 3. Puzzle-piece reveal (0x258f58)
A mask holds the piece id per pixel; a rect table (0x258fd7, 9 {x,y,w,h}) bounds each piece, and per call piece `rc>>4` is copied from the finished picture where `mask == k`. Seeking is trivial because the state replays from the script table.

## 4. Menu poll loop with retrace wait (0x25a263 / 0x25abb2)
`in al,60h`, compare against Up/Down/Enter/Space/F1/Backspace/1/Esc/S, idle counter >= 0x4d2 triggers the blink. Scroll steps wait for the next vertical retrace (`0x3da` bit 3) through 35 steps - the animation speed is the monitor refresh, 60 Hz assumed. The port turns this blocking code into a generator (`yield 'p'` poll tick, `yield 'v'` retrace wait) so the same control flow runs on the browser clock.

## 5. Arithmetic-coder unpacker (0x2544b7)
Decodes the pictures and masks into 640x480 index buffers at start-up. Not ported: its output is stored as gzipped assets.
