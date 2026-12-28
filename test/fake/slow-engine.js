// The real speech engine on a computer that can't keep up: while the file FAKE_SLOW exists, each tenth of a second of sound on
// a track takes as many milliseconds more as the file says. Used through OPENDEBRIEF_ENGINE. "200 until light" in the file: only
// until the light model has taken over, which a real computer that is too slow for the other one keeps up with.
const { existsSync, readFileSync } = require('node:fs');
const nap = new Int32Array(new SharedArrayBuffer(4));
const on = process.on.bind(process);
const send = process.send.bind(process);
let light = false;
process.send = (m, ...rest) => {
  if (m.t === 'switched') light = true;
  return send(m, ...rest);
};
const extra = () => {
  if (!existsSync(process.env.FAKE_SLOW)) return 0;
  const [ms, until] = readFileSync(process.env.FAKE_SLOW, 'utf8').split(' ');
  return until && light ? 0 : Number(ms);
};
process.on = (event, fn) =>
  on(event, event !== 'message' ? fn : (m) => {
    if (m.t === 'audio') Atomics.wait(nap, 0, 0, extra());
    fn(m);
  });
require('../../dist/engine.js');
