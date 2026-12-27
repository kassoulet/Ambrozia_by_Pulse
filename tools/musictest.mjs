// node tools/musictest.mjs [URL] [--short] [--pictures] : music against picture (musiclib.mjs says how).
//   URL: a live page instead of web/; WEB=DIR: serve another copy of web/ (e.g. an older version)
//   TRACK=4: a track of the disk instead of the intro (its "picture" is the position in the bar; the menu does not follow the music)
//   --short: start, jumps and pause only; --pictures: only print a fingerprint of the paused picture at each jump time
import { fileURLToPath } from 'url';
import { chiptuneRender, musicTest } from './musiclib.mjs';
const web = fileURLToPath(new URL('../web', import.meta.url)), track = +process.env.TRACK || 0;
const NAMES = ['mystyles.xm', ...JSON.parse((await import('fs')).readFileSync(web + '/assets/extra.json')).names];
await musicTest({
  web, root: process.env.WEB, page: track ? '#track=' + track : '', canvas: '#c', ready: 'window.demoReady === true',
  render: await chiptuneRender(web, 'vendor/chiptune3.worklet.js', { interpolationFilter: 8 }),
  modules: [{ file: 'assets/music/' + NAMES[track], from: 0, secs: 90 }],
  play: `amb.playing || (document.querySelector('#go').hidden ? amb.toggle() : amb.start('${track ? 'skip' : 'intro'}'))`,
  pause: 'amb.playing && amb.toggle()', playing: 'amb.playing', jump: t => `amb.seek(${t})`, time: 'amb.cur()',
  beforePictures: "amb.start('intro').then(() => amb.toggle())", jumps: [5.33, 12.1, 20.7, 28.05, 36.3, 44.6, 52.7, 60.2, 68.3], long: 44,
});
