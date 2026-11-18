# AMBROZIA.EXE - reverse-engineering notes (Pulse, Apr 1997, music disk)

## Container / requirements
- `AMBROZIA.EXE` 878,780 B = 11,520 B MZ stub (LZ-style first stage, entry 0x5e, "PMODE/W v1.33 DOS extender, Daredevil and Tran") + `PMW1` overlay at file offset 0x2d00 (objects, compressed pages).
  Same route as b-hyper: `unpack_clean.py` runs the stub under Unicorn (`unpack_pmodew.py` = PMODE/W loader emulation, DOS file I/O on the EXE itself) and dumps 64 MB RAM at the program entry.
  Takes ~1 s. `python3 unpack_clean.py OUT.bin` (no `-I`: needs unicorn). `emucore.py` reads it from env `AMB_MEM` (default: scratch dir; regenerate it).
- Program entry **0x242330** (`jmp`, "WATCOM C/C++32 Run-Time system" string at 0x242332). Flat model: CS=0x868, DS=0x860 base 0 (PMODE/W's own GDT at 0x1bf10 is reused), PSP = LDT selector 0x24 (Watcom cstart `mov ax,24h`).
  Code 0x101000.. (main, MIDAS-glue) and 0x23c000-0x25b000 (Watcom RTL, MIDAS 0.7.b1, the demo's effect code 0x254000-0x25b000); data 0x1b000-0x23000, packed bitmaps in the 0x100000+ data (e.g. 0x104e28, 0x10191c, 0x133f54, 0x13e8ac, 0x13fee8).
- Needs (NFO + strings): 386, **VESA 640x480x256 with linear framebuffer, mode 0x4101, UniVBE 5.2+** (it calls VBE 4F00/4F01 through DPMI 0300, DPMI 0800 physical mapping, then INT 10h 4F02), mouse (not needed by the emulation: INT 33h answers 0),
  a sound card: **MIDAS Sound System 0.7.b1** (menu in text mode unless `-A`; entries GUS, GUS PnP, GUS sw, PAS, WSS, SB1..16, **No Sound**). Switches: `-R` no vblank waiting in scrolling, `-2` vblank called 1/2 times, `-A` no autodetect.
- Files opened by name through DOS: `ambrozia.xm bboat2.xm celtic.xm cryboy.xm end-part.xm field-da.xm forest.xm fountain.xm voyage.xm mystyles.xm suspiria.xm untouch.xm` (table at 0x1d00c), `CON`. Pictures are inside the EXE (no external data file).
  `YBTFQOKB.COM`, `-U-ACE-V-.GG` are scene extras (not used by the EXE).

## Emulation stubs needed (emucore.py)
INT 21h (30h PharLap probe EBX='PHAR', 4Ah = resize flat DS **in 4K pages, EBX=0 is a query; ES=DS: set DS limit = EBX pages** like b-hyper, 25h/35h, 3Dh/3Fh/42h/3Eh/40h, 2Ah/2Ch, 08h/0Bh key input, 44h), INT 10h (mode set, text calls, **4F02 direct**), INT 33h, INT 2Fh,
DPMI INT 31h: 0000/0006-000A descriptors (LDT, at 0x3ff00000 - **not in low RAM: the demo overwrites 0x2f0000 with pictures**), 0100 (DOS block, buffer pool 0x60000), 0200/0204/0205, 0300 (VBE 4F00/4F01, other real-mode ints ignored), 0400, 0500, 0501, 0800 (LFB at 0x30000000).
Pitfalls: the first run died at `pop fs` because the LDT sat inside the picture buffer; Watcom `sbrk` asks `INT 21h/4Ah` and needs the DS limit to follow.
MIDAS config menu is driven by keys: INT 21h/08h returns scan codes in two calls (0, scancode): 12 x Down (0,0x50) + Enter (13) selects "No Sound"; the following menus are skipped by the demo.

## Timing / music link (verified)
- MIDAS **dostimer** (0x247xxx, ISR 0x2478e8 installed with INT 21h AX=2504h) synchronises to the VGA retrace (port 0x3DA). The demo registers a vsync callback **0x101010 = `inc dword [0x253a94]`** (via 0x2419dc = MIDASsetTimerCallbacks): that counter is the global frame counter used by all fades.
- Main loop: **0x101444** (called from main 0x101803); each iteration calls `kbhit` (0x2406ac, return 0x101505), reads `MIDASgetPlayStatus` (0x23f060: `(handle,&ptr)`, struct = {order, pattern, row,...}) and walks the **script table at 0x1e5a8, 16-byte records {init_fn, step_fn, order, row}**
  (57 records; terminator 0x101240). A record is fired when position >= (order,row): `init_fn` is called once, `step_fn` every loop iteration afterwards. The positions are XM order/row, so playback = pure function of music position (+ fade counter = frame count).
  Script observed (for the module opened first, `mystyles.xm`): rec0 `0x25a0af` (set mode 4101, load logo) /step `0x25a017` palette fade driven by [0x253a94]; rec 3 `0x254470` load palette; recs 4..12 `0x258f58` (reveal puzzle piece k of the picture: mask 0x27c000 = piece id per pixel, picture 0x2c7000, rect table at 0x258fd7 stride 16 {x,y,w,h}, counter 0x258fd3 += 0x10);
  recs 16..44 `0x258ef4/0x258f01/0x258ee5` (flash/highlight outline of piece: writes 0xFF on the piece edge pixels), `0x25a144/0x25a100/0x25a05f` white flash and background pictures, lyric text lines are blitted by further init functions, then at ~72 s a full-screen picture ("MY STYLES" cover) appears = the player screen.
  Open: which module the demo starts with / how the picture+track menu chooses it (we saw `mystyles.xm` first with no input), and whether every module has its own script (this table has orders 0..10 only, i.e. an intro).
- Back buffer pointer [0x253a90] (640x480 8-bit), copied to LFB each frame. Packers: 0x25448a = simple RLE (dword size, signed-count runs), **0x2544b7 = adaptive arithmetic coder** (5 contexts, used for the big pictures; not ported - take the decoded pictures from emulator RAM instead).

## Golden frames (done)
`python3 harness.py MODULE FRAMES OUTDIR [step]` (cwd re/, no -I): boots the original under Unicorn to the main loop with a **virtual clock** (1 main-loop iteration = 1 retrace = 1/60 s; assumed HZ=60, the real refresh is unknown: tune `HZ` against a DOSBox run), replaces MIDASgetPlayStatus with `re/xm_times/<module>.json` (made by `xmtime.py`, XM order/row -> seconds, same tool as b-hyper, patched for missing patterns in crying boy) and writes PNGs (palette tracked from VGA DAC writes).
First 72 s of the mystyles intro in about 1 minute of host time: `golden/mystyles_intro_sheet.png` (logo fade-in, puzzle reveal "Music / Jogeir / Scorpik / Unreal / SFX", white flash, lyrics, cover). Speed ~3M guest insn/s (every palette OUT goes through Python).

## Next
1. Extract the decoded pictures/palettes from emulator RAM (mask 0x27c000, pictures 0x2c7000/0x312000, palettes 0x2540a0 / 0x253aa0) and the other 11 modules' scripts (run the harness with each XM; decide how the module is selected - input at the menu after the intro?).
2. Port the intro as pure function of music time (JS, 640x480 shown 4:3 per the brief; original pixels are square in this VESA mode but 4:3 display is requested), with libopenmpt from `../b-hyper/web/vendor`, bit-compare with `golden/` frames via a `tools/cmp.py`.
3. Then the player screens (spectrum/scroller?) after ~72 s - not looked at yet.
