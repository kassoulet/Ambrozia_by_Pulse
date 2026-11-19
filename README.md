# AMBROZIA (Pulse, April 1997, music disk) - JavaScript port of the intro + reverse engineering

## Run
```
cd web && python3 -m http.server 8000      # http://localhost:8000/  (no build; sound starts with the first click)
node tools/uitest.mjs                      # ~30 checks, headless google-chrome (CDP): splash, intro play/pause/seek, menu, deep links, exit, mobile
```
The page opens directly in the app. A splash offers **"Enter the music disk (skip the 73 s intro)"** or **"Start with the original intro"** (choice remembered in localStorage `amb.start`; "Skip intro" / "Replay intro" stay in the bar). Display is 640x480 shown at **4:3** (VESA 0x4101, square pixels); the 320x200 info screen and the DOS text screens are stretched to the same 4:3. Music = the real XM files through libopenmpt (chiptune3, `web/vendor`, from `../b-hyper/web/vendor`). Pause and seek work everywhere (intro = whole 73 s timeline, a module = that module; seeking back into the intro replays it). Responsive: below 820 px the track panel goes under the picture and the bar is sticky.
Deep links: `#track=1..12`, `#track=13` = hidden "happy end" module, `#intro`. The hash follows the selected track.

## Controls
| Key | Original DOS program | Web |
|---|---|---|
| Up / Down | previous / next name, animated 35-step scroll | same |
| Enter | load + play the selected track | same (held Enter deduped to 1/s) |
| Space, F1, Backspace | info screen (mode 13h effects) | same; Esc = back (not quit) |
| 1 | blink animation of the eye (also every 12.34 s idle) | same |
| Esc, S | quit to DOS (nothing printed) | blank DOS text screen, any key / click = start again |
| P | - | pause / play (intro: Space too; Enter/Esc skip the intro) |
| Left / Right, Home / End | - | seek -/+ 5 s (Shift 10 s), start / end |
| PgUp / PgDn | - | previous / next track |
| + - M, F, ? / H | - | volume, mute, fullscreen, help overlay |
Mouse / touch: the two arrows and the three names on the picture, the TRACKS panel (12 entries with thumbnails), prev / play / next, seek bar, volume, Info, fullscreen. The original has no mouse code at all. After a module ends nothing happens (the original loops nothing and never advances; `auto-next` is an unchecked web-only option).

## Layout
* `AMBROZIA.EXE *.XM ...` originals, untouched.
* `re/` reverse engineering: `unpack_clean.py`/`unpack_pmodew.py` (PMODE/W loader under Unicorn), `emucore.py` (DOS/DPMI/VBE/VGA stubs), `harness.py` (boots the original to its main loop with a virtual clock, writes golden frames: `RAW=dir`), `xmtime.py` + `xm_times/` (XM order/row -> seconds), `NOTES.md` (long-form log, effect routines, addresses), `golden/` (contact sheet).
* `tools/extract_assets.py` cuts the decoded pictures/masks/palettes out of emulator RAM into `web/assets`; `tools/extract_menu.py` the menu/info data (`menu.bin.gz`, `itab.bin.gz`, art table in `amb.json`); `tools/dump.mjs` renders the intro headless, `tools/dump_menu.mjs` the menu; `tools/cmp.py` diffs it against the harness frames; `tools/extract_extra.py` (credits, font, titles, happy card/module), `tools/figures.mjs` + `tools/figures.py` (render `figures/*.png` for the write-ups), `tools/uitest.mjs` UI test (from b-hyper).
* `web/` the player: `js/demo.js` (the intro, ~100 lines), `js/menu.js` (menu + info screen + quit states, `select(i)` for the web list), `js/main.js` (modes intro/app/exit/happy, UI, audio), `assets/` (`*.bin.gz` raw 640x480 index pictures / masks, `amb.json` palettes + tables, `xm_times.json`, `music/mystyles.xm`), `vendor/`.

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
Assumptions of that model: time is 1/300 s units, tick = 100 Hz, retrace = **60 Hz** (VESA 640x480 refresh is a guess), one idle poll of port 0x60 per tick (the real poll rate is CPU speed; only matters for the exact tick of idle events, which fire at counter 1234 either way), MIDAS stop/load/play take 0 time, key press/release times are whatever the script says (a real keyboard + OS gives a different phase; held Enter reloads every poll in the original, the web dedupes to 1/s). Not reproduced: periodic routines 0x25a76b/0x25a7b4/0x25a7fd (dead: they depend on `[0x253a98]`, which nothing writes), `-R`/`-2` switches ([0x2543a0] = 1 default = a retrace per scroll step).
**Session 4 additions, verified differently**: Esc/S exit prints nothing - confirmed in the harness (`EXITCAP=file`, original returns with mode 3 and zero printf calls). The hidden path (ESA), credits text, `happy-end.xm`, and the happy card are extracted from emulator RAM / the EXE (`tools/extract_extra.py`), **not** run through the harness (it has no argv). The text screens use a stand-in VGA font (FullCyrSlav-VGA16, 8 px wide instead of the BIOS ROM's 9) stretched to 4:3. List clicks / prev / next select instantly (no 35-step scroll) and use the same load path as Enter. Web-only: prev/next, seek, volume, auto-next, restart after quit. The web `Menu` has no timer ISR; the harness needs none either (see NOTES).

## Pitfalls found while emulating
See `re/NOTES.md` (LDT placement, Watcom sbrk / INT 21h 4Ah, MIDAS config menu keys).

## Write-ups
`WRITEUP-effects.md` (screens and effects, with `figures/`), `WRITEUP-asm.md` (best routines).

## Write-ups on the site

`../tools/mkwriteups.sh . web` regenerates `web/writeups/` from `WRITEUP-*.md`.
