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

it('saves in the next place when the first is blocked, and says which one was', () => {
  const work = mkdtempSync(join(tmpdir(), 'od-'));
  const file = join(work, 'file');
  writeFileSync(file, '');
  const bad = join(file, 'OpenDebrief');
  const good = join(work, 'home');
  expect(meetingFolder([bad, good], 'm')).toEqual({ dir: join(good, 'm'), blocked: bad });
  expect(meetingFolder([good, bad], 'n')).toEqual({ dir: join(good, 'n'), blocked: null });
  expect(readdirSync(join(good, 'm'))).toEqual([]);
  expect(() => meetingFolder([bad], 'm')).toThrow("doesn't let OpenDebrief save files");
});
