import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { answer, letGo } from '../src/main/sound';

const meeting = () => {
  const dir = mkdtempSync(join(tmpdir(), 'od-'));
  writeFileSync(join(dir, 'me.wav'), Buffer.alloc(300_000, 7));
  return dir;
};

it('gives the asked piece of a track', async () => {
  const r = await answer(meeting(), 'sound://me/', 'bytes=100-199');
  expect([r.status, r.headers.get('Content-Range'), (await r.arrayBuffer()).byteLength]).toEqual([206, 'bytes 100-199/300000', 100]);
});

it('stops reading the files of a meeting that is deleted, and of no other', async () => {
  const [gone, kept] = [meeting(), meeting()];
  const [a, b] = [await answer(gone, 'sound://me/', null), await answer(kept, 'sound://me/', null)];
  await letGo(gone);
  await expect(a.arrayBuffer()).rejects.toThrow();
  expect((await b.arrayBuffer()).byteLength).toBe(300_000);
});
