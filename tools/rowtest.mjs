// node tools/rowtest.mjs : does the intro's row table fit the music?  Every row of web/assets/xm_times.json is compared with the
// moment the page's own libopenmpt (the worklet, run here) plays it, 32 samples at a time.
import fs from 'fs';
const web = new URL('../web/', import.meta.url), BLOCK = 32, LIMIT = 2;      // ms
const RATE = 48000, SPEED = Math.floor(RATE * 2.5 / 114) / (RATE * 2.5 / 114);   // as in web/js/main.js
const table = JSON.parse(fs.readFileSync(new URL('assets/xm_times.json', web))).rows;
let Processor, where;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage: m => { if (m.cmd === 'pos') where = m; } }; } };
globalThis.registerProcessor = (_, c) => { Processor = c; }; globalThis.sampleRate = RATE; globalThis.currentTime = 0;
await import(new URL('vendor/chiptune3.worklet.js', web)); await new Promise(r => setTimeout(r, 300));
const m = new Processor(), send = (cmd, val) => m.handleMessage_({ data: { cmd, val } }), rows = [], l = new Float32Array(BLOCK), r = new Float32Array(BLOCK);
send('config', { repeatCount: 0, stereoSeparation: 100, interpolationFilter: 1 }); send('play', fs.readFileSync(new URL('assets/music/mystyles.xm', web)));
for (let n = 0; rows.length < table.length; n++) {
  m.process([], [[l, r]], {});
  const last = rows.at(-1); if (!last || last[0] !== where.order || last[1] !== where.row) rows.push([where.order, where.row, n * BLOCK / RATE]);
}
const same = table.filter((x, i) => x[0] === rows[i][0] && x[1] === rows[i][1]).length;
const far = speed => Math.max(...table.map((x, i) => Math.abs(x[2] * speed - rows[i][2]))) * 1000;
const ok = same === table.length && far(SPEED) < LIMIT && fs.readFileSync(new URL('js/main.js', web), 'utf8').includes('SPEED=Math.floor(RATE*2.5/114)/(RATE*2.5/114)');
console.log(`${ok ? 'ok  ' : 'FAIL'} ${same} of ${table.length} rows in the same order, furthest ${far(SPEED).toFixed(2)} ms (without SPEED ${far(1).toFixed(1)} ms)`);
process.exit(ok ? 0 : 1);
