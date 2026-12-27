import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { SpeechModel } from '../src/model/speech';
import { Recordings } from '../src/main/recordings';

const now = vi.hoisted(() => ({ looking: 0, writing: 0 }));
/** goes on until it is stopped, and lets its files go a moment later */
const until = (what: 'looking' | 'writing') => {
  now[what]++;
  let stop!: () => void;
  const done = new Promise<never>((_r, no) => (stop = () => void setTimeout(() => {
    now[what]--;
    no(new Error('stopped'));
  }, 30)));
  done.catch(() => {});
  return { done, stop };
};
vi.mock('../src/main/reader', () => ({
  readSound: (_files: string[], o: { opened(which: number[], seconds: number): void }) => {
    setTimeout(() => o.opened([0], 60));
    return until('looking');
  },
}));
vi.mock('../src/main/fileJob', () => ({ NoSound: class extends Error {}, writeDown: () => until('writing') }));

it('lets go of a meeting that is deleted, whether it is asked about, waits or is being written down', async () => {
  const root = mkdtempSync(join(tmpdir(), 'od-'));
  const written = vi.fn();
  const process = { close: () => {} } as never;
  const r = new Recordings({ temp: join(root, 'temp'), places: () => [root], recorder: 'none', myName: () => '', model: () => ({ name: 'm' }) as SpeechModel, getModels: async () => {}, load: () => ({ engine: process, voices: null }), free: () => true, busy: () => {}, settled: () => true, written, words: String, changed: () => {} });
  const meeting = () => {
    const dir = mkdtempSync(join(root, 'm-'));
    writeFileSync(join(dir, 'them.wav'), '');
    r.again({ dir, title: dir, startedAt: 0 });
    return dir;
  };
  const begin = async () => {
    await vi.waitFor(() => expect(r.state.asking?.seconds).toBe(60));
    r.begin(r.state.asking!.id, { title: '', startedAt: 0, language: 'en' });
  };

  const asked = meeting();
  await vi.waitFor(() => expect(r.state.asking?.seconds).toBe(60));
  await r.letGo(asked);
  expect([r.state.asking, now.looking]).toEqual([null, 0]);

  const first = meeting();
  await begin();
  await vi.waitFor(() => expect(now.writing).toBe(1));
  const second = meeting();
  await begin();
  const third = meeting();
  await begin();
  expect(r.state.waiting).toBe(2);
  await r.letGo(second);
  expect([r.state.waiting, now.writing]).toEqual([1, 1]);
  await r.letGo(first);
  // the next one has its turn
  await vi.waitFor(() => expect([r.state.job?.title, r.state.waiting, now.writing]).toEqual([third, 0, 1]));
  await r.letGo(third);
  await vi.waitFor(() => expect(r.state.job).toBeNull());
  expect([now.writing, r.state.error, written.mock.calls.length]).toEqual([0, null, 0]);
});
