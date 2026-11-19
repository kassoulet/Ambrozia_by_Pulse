# AMBROZIA (Pulse, April 1997, music disk) - JavaScript port of the intro + reverse engineering

## Run
```
cd web && python3 -m http.server 8000      # http://localhost:8000/  (click / Space to start; sound needs a user gesture)
node tools/uitest.mjs                      # play / pause / seek smoke test (headless google-chrome, CDP)
```
Player: 640x480 canvas shown at **4:3** (the original runs VESA mode 0x4101 = 640x480x256, square pixels, so 4:3 is the native shape), music = the real `mystyles.xm` through libopenmpt
(chiptune3, `web/vendor`, copied from `../b-hyper/web/vendor`), play/pause, seek bar that works anywhere, fullscreen. Keys: Space, Left/Right (5 s, Shift 10 s), Home/End, F, M.
The picture is a pure function of the music position: frame tick `k = floor(t*100)`, the state is replayed from tick 0 (about 7300 cheap iterations), so seeking is just `setPos` + re-render.

## What is covered
Only the **scripted intro, 0 - 73.3 s** of `mystyles.xm` (logo fade-in, puzzle-piece reveal of the picture, white flash + palette fade, lyric outlines, white flash into the "MY STYLES" cover, fade-in).
After that the original runs an *interactive* track menu (keys Up/Down/Enter/Space/S/Esc, reads port 0x60) over the cover; it is **not ported**: the player keeps the last intro frame while the module plays on.
The other 11 modules have **no script of their own** (see `re/NOTES.md`): the 57-record script table is run once, hard-wired to `mystyles.xm`; the menu then loads whatever track is picked and just plays it.

## Layout
* `AMBROZIA.EXE *.XM ...` originals, untouched.
* `re/` reverse engineering: `unpack_clean.py`/`unpack_pmodew.py` (PMODE/W loader under Unicorn), `emucore.py` (DOS/DPMI/VBE/VGA stubs), `harness.py` (boots the original to its main loop with a virtual clock, writes golden frames: `RAW=dir`), `xmtime.py` + `xm_times/` (XM order/row -> seconds), `NOTES.md` (long-form log, effect routines, addresses), `golden/` (contact sheet).
* `tools/extract_assets.py` cuts the decoded pictures/masks/palettes out of emulator RAM into `web/assets`; `tools/dump.mjs` renders the port headless; `tools/cmp.py` diffs it against the harness frames; `tools/uitest.mjs` UI test (from b-hyper).
* `web/` the player: `js/demo.js` (the port, ~100 lines), `js/main.js`, `assets/` (`*.bin.gz` raw 640x480 index pictures / masks, `amb.json` palettes + tables, `xm_times.json`, `music/mystyles.xm`), `vendor/`.

## Check against the original (bit-exact test)
```
cd re && AMB_MEM=<mem_clean.bin from unpack_clean.py> RAW=/tmp/g RAWSTEP=20 python3 harness.py mystyles 99999 /tmp/p 1000   # golden: ~1 min, stops at the end of the scripted loop
cd .. && node tools/dump.mjs /tmp/m 20 "" crc && python3 -I tools/cmp.py /tmp/m /tmp/g      # pixel + palette diff of every 20th frame; crc.json of mine vs /tmp/g/crc.json = every frame
```

## Exact vs approximated (be honest)
**Bit-exact against the Unicorn emulation of the original**: all 7333 frames of the intro (ticks 0..7332 at 100 Hz; 640x480 index buffer **and** 256-entry DAC palette; 0 differing frames by crc32, and 0 differing pixels / palette entries on the 367 frames compared in full). Also exact at the 60 Hz tick assumed by the first harness version (all 4400 frames). The port is not a guess: it follows the original's loop (script table 0x1e5a8, the "init when music position reaches record n-1" rule incl. the two-compare logic of 0x101444, fade 0x25a017 with the 16-bit fixed-point delta of 0x259fd2, piece reveal 0x258f58, outline 0x258f01, cover 0x25a144) and uses the original's own decoded data from RAM (the arithmetic-coder unpacker 0x2544b7 is **not** ported, its outputs are stored as `web/assets/*.bin.gz`).

**Assumptions / approximations (what "exact" is relative to):**
* **Timing model.** The harness (hence the port) runs one main-loop iteration per tick of the demo's frame counter `[0x253a94]`. The original registers that counter with `MIDASsetTimerCallbacks(100000 mHz, displayRate=FALSE, preVR=0x101010)` = a **100 Hz** timer (not the vertical retrace: the first notes' assumed 60 Hz was wrong; fades are 64 ticks = 0.64 s, not 1.07 s), while the loop itself free-runs. The port samples it once per tick, so event times are quantised to 10 ms and the phase of a counter reset inside a tick is unknown (at most 1 palette step of difference during fades). The real PIT rate is not exactly 100 Hz (1193182/11932 = 99.998 Hz): ignored.
* **Music position.** The original reads `MIDASgetPlayStatus` (order,row of what the sound card is playing, ahead of the audible output by the card's buffer); the harness replaces it with the XM order/row -> seconds table (`xmtime.py`, tempo/speed/jump model), so the port assumes row start = the time libopenmpt plays it. With a real card the visuals would be offset by an unknown buffer latency (tens of ms); not reproducible here ("No Sound" forced in the harness).
* Display: the CRT/DAC is shown as plain 6-bit -> 8-bit `(v<<2)|(v>>4)` RGB; no scanlines.
* Not ported: the track menu (and the info screen, mode 13h) after 73.3 s.

## Pitfalls found while emulating
See `re/NOTES.md` (LDT placement, Watcom sbrk / INT 21h 4Ah, MIDAS config menu keys).
