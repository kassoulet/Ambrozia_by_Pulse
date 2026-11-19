# AMBROZIA (Pulse, April 1997, music disk) - JavaScript port of the intro + reverse engineering

## Run
```
cd web && python3 -m http.server 8000      # http://localhost:8000/  (click / Space to start; sound needs a user gesture)
node tools/uitest.mjs                      # play / pause / seek smoke test (headless google-chrome, CDP)
```
Player: 640x480 canvas shown at **4:3** (the original runs VESA mode 0x4101 = 640x480x256, square pixels, so 4:3 is the native shape), music = the real `mystyles.xm` through libopenmpt
(chiptune3, `web/vendor`, copied from `../b-hyper/web/vendor`), play/pause, seek bar that works anywhere, fullscreen. Keys: Space (intro: play/pause; menu: info screen, pause = P), Left/Right (5 s, Shift 10 s), Home/End, F, M; in the menu Up/Down/Enter/1/Esc or the on-screen buttons.
The picture is a pure function of the music position: frame tick `k = floor(t*100)`, the state is replayed from tick 0 (about 7300 cheap iterations), so seeking is just `setPos` + re-render.

## What is covered
The **scripted intro, 0 - 73.3 s** of `mystyles.xm` (logo fade-in, puzzle-piece reveal, flashes, lyric outlines, "MY STYLES" cover) **and the interactive menu that follows** (`web/js/menu.js`): Up/Down scroll the 140x105 track-name window (35 steps, one retrace each, arrow buttons pressed/released), Enter loads and plays the selected module (art of the track from the atlas), `1` or 12.34 s idle = blink animation, Space/F1/Backspace = info screen (VGA mode 13h, four palette/displacement effects chosen by the frame counter, Esc = back).
All 12 modules are wired (`web/assets/music`, order of the original's table 0x1e570); Enter restarts the player on the new module. The 11 other modules have no script of their own (see `re/NOTES.md`).
Esc / `S` in the menu quit to DOS in the original: ignored in the port. Seek bar: intro = whole timeline (seeking back into the intro resets the menu); after Enter it seeks the current module only.

## Layout
* `AMBROZIA.EXE *.XM ...` originals, untouched.
* `re/` reverse engineering: `unpack_clean.py`/`unpack_pmodew.py` (PMODE/W loader under Unicorn), `emucore.py` (DOS/DPMI/VBE/VGA stubs), `harness.py` (boots the original to its main loop with a virtual clock, writes golden frames: `RAW=dir`), `xmtime.py` + `xm_times/` (XM order/row -> seconds), `NOTES.md` (long-form log, effect routines, addresses), `golden/` (contact sheet).
* `tools/extract_assets.py` cuts the decoded pictures/masks/palettes out of emulator RAM into `web/assets`; `tools/extract_menu.py` the menu/info data (`menu.bin.gz`, `itab.bin.gz`, art table in `amb.json`); `tools/dump.mjs` renders the intro headless, `tools/dump_menu.mjs` the menu; `tools/cmp.py` diffs it against the harness frames; `tools/uitest.mjs` UI test (from b-hyper).
* `web/` the player: `js/demo.js` (the intro, ~100 lines), `js/menu.js` (menu + info screen), `js/main.js`, `assets/` (`*.bin.gz` raw 640x480 index pictures / masks, `amb.json` palettes + tables, `xm_times.json`, `music/mystyles.xm`), `vendor/`.

## Check against the original (bit-exact test)
```
cd re && AMB_MEM=<mem_clean.bin from unpack_clean.py> RAW=/tmp/g RAWSTEP=20 python3 harness.py mystyles 99999 /tmp/p 1000   # golden: ~1 min, stops at the end of the scripted loop
cd .. && node tools/dump.mjs /tmp/m 20 "" crc && python3 -I tools/cmp.py /tmp/m /tmp/g      # pixel + palette diff of every 20th frame; crc.json of mine vs /tmp/g/crc.json = every frame
```

Menu golden test (key script `U:scancode,...`, U in 1/300 s, scancode = what port 0x60 reads, 0x80|code = release; see the MENU comment in `re/harness.py`):
```
cd re && MENU="300:50,330:d0,6000:39,6032:b9,6600:01,6601:81" MENUT=2600 RAW=/tmp/gm RAWSTEP=20 python3 harness.py mystyles 99999 /tmp/p 100000
cd .. && node tools/dump_menu.mjs /tmp/mm "300:50,330:d0,6000:39,6032:b9,6600:01,6601:81" 2600 20 && python3 -I tools/cmp.py /tmp/mm /tmp/gm   # + crc.json of every tick
```

## Exact vs approximated (be honest)
**Bit-exact against the Unicorn emulation of the original**: all 7333 frames of the intro (ticks 0..7332 at 100 Hz; 640x480 index buffer **and** 256-entry DAC palette; 0 differing frames by crc32, and 0 differing pixels / palette entries on the 367 frames compared in full). Also exact at the 60 Hz tick assumed by the first harness version (all 4400 frames). The port is not a guess: it follows the original's loop (script table 0x1e5a8, the "init when music position reaches record n-1" rule incl. the two-compare logic of 0x101444, fade 0x25a017 with the 16-bit fixed-point delta of 0x259fd2, piece reveal 0x258f58, outline 0x258f01, cover 0x25a144) and uses the original's own decoded data from RAM (the arithmetic-coder unpacker 0x2544b7 is **not** ported, its outputs are stored as `web/assets/*.bin.gz`).

**Assumptions / approximations (what "exact" is relative to):**
* **Timing model.** The harness (hence the port) runs one main-loop iteration per tick of the demo's frame counter `[0x253a94]`. The original registers that counter with `MIDASsetTimerCallbacks(100000 mHz, displayRate=FALSE, preVR=0x101010)` = a **100 Hz** timer (not the vertical retrace: the first notes' assumed 60 Hz was wrong; fades are 64 ticks = 0.64 s, not 1.07 s), while the loop itself free-runs. The port samples it once per tick, so event times are quantised to 10 ms and the phase of a counter reset inside a tick is unknown (at most 1 palette step of difference during fades). The real PIT rate is not exactly 100 Hz (1193182/11932 = 99.998 Hz): ignored.
* **Music position.** The original reads `MIDASgetPlayStatus` (order,row of what the sound card is playing, ahead of the audible output by the card's buffer); the harness replaces it with the XM order/row -> seconds table (`xmtime.py`, tempo/speed/jump model), so the port assumes row start = the time libopenmpt plays it. With a real card the visuals would be offset by an unknown buffer latency (tens of ms); not reproducible here ("No Sound" forced in the harness).
* Display: the CRT/DAC is shown as plain 6-bit -> 8-bit `(v<<2)|(v>>4)` RGB; no scanlines.
**Menu / info screen: bit-exact against the Unicorn emulation** for three key scripts (idle blink at tick 1013, Down x3 with wrap, Up with wrap 0 -> 12 -> 11, Enter on several tracks incl. track 0's different art branch, key `1`, held Down repeating, Space -> info -> Esc; and a 3600-tick info run covering all 4 effects and the counter wrap): every tick's 640x480 / 320x200 index buffer + palette crc32 identical (7900 ticks), full pixel + palette diffs of 287 sampled frames: 0.
Assumptions of that model: time is 1/300 s units, tick = 100 Hz, retrace = **60 Hz** (VESA 640x480 refresh is a guess), one idle poll of port 0x60 per tick (the real poll rate is CPU speed; only matters for the exact tick of idle events, which fire at counter 1234 either way), MIDAS stop/load/play take 0 time, key press/release times are whatever the script says (a real keyboard + OS gives a different phase; held Enter reloads every poll in the original, the web dedupes to 1/s). Not reproduced: periodic routines 0x25a76b/0x25a7b4 (dead: they depend on `[0x253a98]`, which nothing in the program writes), Esc/S quit, `-R`/`-2` switches ([0x2543a0] = 1 default = a retrace per scroll step), mouse. The web `Menu` has no timer ISR; the harness needs none either (see NOTES).

## Pitfalls found while emulating
See `re/NOTES.md` (LDT placement, Watcom sbrk / INT 21h 4Ah, MIDAS config menu keys).
