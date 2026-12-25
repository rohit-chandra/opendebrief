import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelProcess } from '../src/main/engineProcess';

type To = { t: 'load' | 'begin' | 'audio' | 'end' | 'hang'; n?: number };
type From = { t: 'loaded' | 'heard' | 'ended' | 'error'; n?: number; message?: string };

const dir = mkdtempSync(path.join(tmpdir(), 'od-model-'));
/** a model that takes 300 ms to load, blocked, like the real one */
const script = (load: string) => {
  const file = path.join(dir, `${Math.random()}.js`);
  writeFileSync(
    file,
    `process.on('message', (m) => {
      if (m.t === 'load') { ${load} }
      else if (m.t === 'audio') process.send({ t: 'heard', n: m.n });
      else if (m.t === 'end') process.send({ t: 'ended' });
      else if (m.t === 'hang') process.removeAllListeners('message');
    });
    process.on('disconnect', () => process.exit(0));`,
  );
  return file;
};
const SLOW = `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); process.send({ t: 'loaded' });`;
const made: ModelProcess<To, From>[] = [];
const model = (load = SLOW) => {
  const m = new ModelProcess<To, From>(script(load), { t: 'load' });
  made.push(m);
  return m;
};
const user = () => {
  const got: number[] = [];
  return { got, exits: 0, message: (m: From) => void (m.t === 'heard' && got.push(m.n!)), exit() { this.exits++; } };
};
afterEach(() => {
  vi.useRealTimers();
  for (const m of made.splice(0)) m.close();
});

describe('a model process', () => {
  it('works off what was sent while it was still loading, first word included', async () => {
    const m = model();
    const u = user();
    void m.load();
    m.use(u);
    for (let n = 0; n < 50; n++) m.send({ t: 'audio', n });
    expect(u.got).toEqual([]);
    await m.end(u, { t: 'end' });
    expect(u.got).toEqual([...Array(50).keys()]);
    expect(u.exits).toBe(0);
  });

  it('can wait for another model, and misses nothing meanwhile, also if that one fails', async () => {
    for (const begin of [() => model().load(), () => Promise.reject(new Error('no'))]) {
      const other = begin();
      let over = false;
      other.then(() => (over = true), () => (over = true));
      const m = model();
      const u = user();
      const loaded = m.load(other).then(() => over);
      m.use(u);
      m.send({ t: 'audio', n: 1 });
      await m.end(u, { t: 'end' });
      expect(await loaded).toBe(true);
      expect(u.got).toEqual([1]);
      expect(u.exits).toBe(0);
    }
  });

  it('keeps two recordings apart when the second begins before the first is written down', async () => {
    const m = model();
    const [a, b] = [user(), user()];
    void m.load();
    m.use(a);
    m.send({ t: 'audio', n: 1 });
    const first = m.end(a, { t: 'end' });
    m.use(b);
    m.send({ t: 'audio', n: 2 });
    await first;
    await m.end(b, { t: 'end' });
    expect([a.got, b.got]).toEqual([[1], [2]]);
  });

  it('waits as long as the model goes on answering, and ends one that is stuck', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const m = model();
    const [a, b] = [user(), user()];
    await m.load();
    m.use(a);
    m.use(b);
    let done = false;
    const end = m.end(b, { t: 'end' }).then(() => (done = true));
    // nothing ends for a: the model has eleven more minutes of work, and tells so
    for (let n = 0; n < 6; n++) {
      vi.advanceTimersByTime(110_000);
      m.send({ t: 'audio', n });
      await vi.waitFor(() => expect(b.got.length + a.got.length).toBe(n + 1));
      if (n === 0) expect(done).toBe(false);
    }
    expect([a.exits, b.exits]).toEqual([0, 0]);
    m.send({ t: 'hang' });
    vi.advanceTimersByTime(121_000);
    await end;
    expect(b.exits).toBe(1);
  });

  it('is let go only after its last recording', async () => {
    const m = model();
    const u = user();
    await m.load();
    m.use(u);
    m.retire();
    m.send({ t: 'audio', n: 7 });
    await m.end(u, { t: 'end' });
    expect(u.got).toEqual([7]);
    const late = user();
    await vi.waitFor(() => {
      late.exits = 0;
      m.use(late);
      return new Promise<void>((ok, no) => setTimeout(() => (late.exits ? ok() : no(new Error('still there'))), 20));
    });
  });

  it('that can not load tells the recording, and is started again for the next', async () => {
    const mark = path.join(dir, 'tried');
    const m = model(`const fs = require('node:fs'); if (fs.existsSync(${JSON.stringify(mark)})) process.send({ t: 'loaded' }); else { fs.writeFileSync(${JSON.stringify(mark)}, ''); process.send({ t: 'error', message: 'no memory' }); }`);
    const u = user();
    const load = m.load();
    m.use(u);
    await expect(load).rejects.toThrow('no memory');
    await vi.waitFor(() => expect(u.exits).toBe(1));
    await m.end(u, { t: 'end' });
    await m.load();
  });
});
