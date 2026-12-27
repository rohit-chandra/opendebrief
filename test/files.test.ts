import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { FrameParser } from '../src/main/helpers';
import { meetingFolder } from '../src/main/folder';
import { download } from '../src/model/install';

it('reads the recorder output however it is cut into pieces', () => {
  const samples = Float32Array.from([0.25, -0.5, 1]);
  const all = Buffer.concat([Buffer.from('{"t":"mic","uid":null,"name":"Headset"}\n{"t":"pcm","track":"them","ms":120,"n":3}\n'), Buffer.from(samples.buffer), Buffer.from('{"t":"level","me":0,"them":0.5}\n')]);
  for (const size of [1, 7, all.length]) {
    const p = new FrameParser();
    const got = [];
    for (let i = 0; i < all.length; i += size) got.push(...p.push(all.subarray(i, i + size)));
    expect(got).toEqual([{ t: 'mic', uid: null, name: 'Headset' }, { t: 'pcm', track: 'them', ms: 120, samples }, { t: 'level', me: 0, them: 0.5 }]);
  }
});

it('a download carries on where it broke off, and a wrong file is refused', async () => {
  const body = Buffer.from('speech model '.repeat(5000));
  const ranges: (string | undefined)[] = [];
  const server = createServer((req, res) => {
    ranges.push(req.headers.range);
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0);
    res.writeHead(from ? 206 : 200).end(body.subarray(from));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/m`;
  const dir = mkdtempSync(join(tmpdir(), 'od-'));
  const want = { bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') };
  const dest = join(dir, 'm');
  writeFileSync(`${dest}.part`, body.subarray(0, 1000));
  await download(url, dest, want, fetch, () => {});
  expect(ranges).toEqual(['bytes=1000-']);
  expect(readFileSync(dest).equals(body)).toBe(true);
  await expect(download(url, join(dir, 'x'), { ...want, sha256: '0'.repeat(64) }, fetch, () => {})).rejects.toThrow('not the expected one');
  expect(existsSync(join(dir, 'x')) || existsSync(join(dir, 'x.part'))).toBe(false);
  server.close();
});

/** a server with one file that lets go of its first connections in the middle, or just goes silent */
async function shaky(body: Buffer, breaks: (number | null)[], how: 'silent' | 'closed', ranges = true) {
  const asked: number[] = [];
  const server = createServer((req, res) => {
    const from = ranges ? Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0) : 0;
    asked.push(from);
    const until = breaks.length ? breaks.shift()! : body.length;
    if (until === null) return; // not even an answer
    res.writeHead(from ? 206 : 200, { 'content-length': body.length - from });
    if (until >= body.length) return void res.end(body.subarray(from));
    res.write(body.subarray(from, until), () => how === 'closed' && setTimeout(() => res.destroy(), 20));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const dest = join(mkdtempSync(join(tmpdir(), 'od-')), 'm');
  const want = { bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') };
  const get = () => download(`http://127.0.0.1:${(server.address() as AddressInfo).port}/m`, dest, want, fetch, () => {}, undefined, 150);
  return { asked, dest, get, close: () => (server.closeAllConnections(), server.close()) };
}
const model = Buffer.from('summary model '.repeat(5000));

it.each(['silent', 'closed'] as const)('a download carries on by itself when the connection is %s in the middle', async (how) => {
  const s = await shaky(model, [20_000, 50_000], how);
  await s.get();
  expect(s.asked).toEqual([0, 20_000, 50_000]);
  expect(readFileSync(s.dest).equals(model)).toBe(true);
  s.close();
});

it('a download gives up when nothing more comes, and keeps what it has', async () => {
  const s = await shaky(model, [20_000, null], 'silent');
  await expect(s.get()).rejects.toThrow('carry on from there');
  expect(s.asked).toEqual([0, 20_000]);
  expect(readFileSync(`${s.dest}.part`).equals(model.subarray(0, 20_000))).toBe(true);
  await s.get();
  expect(readFileSync(s.dest).equals(model)).toBe(true);
  s.close();
});

it('a server that always starts from the beginning and never gets further is not asked for ever', async () => {
  const s = await shaky(model, Array(9).fill(20_000), 'closed', false);
  await expect(s.get()).rejects.toThrow('carry on from there');
  expect(s.asked.length).toBe(2);
  s.close();
});

it('saves in the next place when the first is blocked, and says which one was', () => {
  const work = mkdtempSync(join(tmpdir(), 'od-'));
  const file = join(work, 'file');
  writeFileSync(file, '');
  const bad = join(file, 'OpenDebrief');
  const good = join(work, 'home');
  expect(meetingFolder([bad, good], 'm')).toEqual({ dir: join(good, 'm'), blocked: bad });
  expect(meetingFolder([good, bad], 'n')).toEqual({ dir: join(good, 'n'), blocked: null });
  expect(readdirSync(join(good, 'm'))).toEqual([]);
  expect(() => meetingFolder([bad], 'm')).toThrow("can't save files");
});
