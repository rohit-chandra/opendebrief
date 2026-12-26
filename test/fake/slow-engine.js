// The real speech engine on a computer that can't keep up: while the file FAKE_SLOW exists, each tenth of a second of sound on
// a track takes as many milliseconds more as the file says. Used through OPENDEBRIEF_ENGINE.
const { existsSync, readFileSync } = require('node:fs');
const nap = new Int32Array(new SharedArrayBuffer(4));
const on = process.on.bind(process);
process.on = (event, fn) =>
  on(event, event !== 'message' ? fn : (m) => {
    if (m.t === 'audio' && existsSync(process.env.FAKE_SLOW)) Atomics.wait(nap, 0, 0, Number(readFileSync(process.env.FAKE_SLOW, 'utf8')));
    fn(m);
  });
require('../../dist/engine.js');
