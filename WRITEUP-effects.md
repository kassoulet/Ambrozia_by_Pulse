# AMBROZIA - effects and screens

Ambrozia (Pulse, 1997) is a 12-module XM music disk. Everything except the first 73 s is driven by a keyboard poll, so the port is a live state machine (`web/js/menu.js`) while the intro is a pure function of the music position (`web/js/demo.js`).

## 1. The scripted intro (0 - 73.3 s, `mystyles.xm`)
A 57-record script {init, step, order, row} is run against the module position. Effects: a palette **fade** (per-channel 16-bit fixed-point delta, 64 ticks at 100 Hz), a **puzzle-piece reveal** (a mask picture holds a piece number per pixel, piece k is copied from the full picture once per call), a white flash, **lyric outlines** (edge pixel 255, four pixels right/below cleared) and the cover. Contact sheet: `re/golden/mystyles_intro_sheet.png`.

## 2. The track menu
![tracks](figures/tracks_sheet.png)

A 640x480 picture with a 140x105 window showing three names of a vertical strip (12 names + a wrap entry). Up/Down scroll it in 35 one-retrace steps while the arrow sprite shows its pressed frame. Enter loads the module and redraws the per-track art from an atlas (two layers, zero = transparent). Idle for 12.34 s (counter 1234 at 100 Hz) or key `1`: the eye blinks.

![eye](figures/eye_frames.png)

## 3. The info screen (Space / F1 / Backspace)
![info](figures/info_effects.png)

Mode 13h, 320x200. A 256x256 texture is read through a per-pixel displacement word plus sine tables, the phase being the frame counter; four variants are chosen by `counter/800` (reset at 3200). A mask copies fixed pixels, so the logo stays crisp. The palette is rewritten every frame.

## 4. The hidden happy end and the exit
![happy](figures/happy_card.png) ![exit](figures/exit_screen.png)

Running the EXE with the undocumented argument `ESA` or `fudGe` skips the menu, plays a 13th module over a 320x200 card and prints the credits on exit (right picture: 9x16 cells with the IBM VGA ROM font table; the cell grid is what the emulated original prints). Esc / S in the menu just returns to DOS and prints nothing. In the web app `#track=13` plays the happy end; Esc shows the blank DOS screen.

Checked by running the original's own `ESA` path in the Unicorn harness: the temp file it writes is identical to the happy-end module, the card (pixels and palette) matches the web assets, and the printed credits give the same 80x25 text screen. Exact vs approximated: see README.
