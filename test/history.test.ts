import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { folderTime, History, readMeeting } from '../src/main/history';
import type { Line } from '../src/types';
import { day, length, names } from '../src/ui/when';

const line = (startMs: number, speaker: string | null, text: string, track: Line['track'] = 'them'): Line => ({ track, startMs, endMs: startMs + 2000, speaker, text });
function save(root: string, name: string, files: Record<string, unknown>): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  for (const [f, x] of Object.entries(files)) writeFileSync(join(dir, f), typeof x === 'string' ? x : JSON.stringify(x));
  return dir;
}
const work = () => mkdtempSync(join(tmpdir(), 'od-'));

describe('past meetings', () => {
  it('finds them in every place, newest first, and skips what is not a meeting', async () => {
    const [a, b] = [work(), work()];
    const lines = [line(1000, null, 'Hi.'), line(4000, 'Priya Shah', 'Shall we start with the login page?'), line(63_000, null, 'Yes, I will.', 'me')];
    const first = save(a, '2026-12-22 09.30.00', { 'transcript.json': { startedAt: '2026-12-22T14:30:00.000Z', lines } });
    const renamed = save(b, 'Budget call', { 'transcript.json': { startedAt: '2026-12-23T14:30:00.000Z', lines } });
    save(a, 'Photos', { 'x.txt': 'x' });
    save(a, 'Other', { 'transcript.json': '{"lines":3}' });
    writeFileSync(join(a, 'notes.txt'), '');
    const list = await new History().list([a, join(a, 'gone'), b, a]);
    expect(list.map((m) => m.dir)).toEqual([renamed, first]);
    expect(list[1]).toEqual({ dir: first, startedAt: Date.parse('2026-12-22T14:30:00Z'), lengthMs: 65_000, people: ['Priya Shah', 'You'], title: null, about: 'Shall we start with the login page?', text: 'some' });
  });

  it('keeps a recording that broke off, and one with a damaged transcript', async () => {
    const root = work();
    save(root, '2026-12-22 09.30.00', { 'me.ogg': '' });
    save(root, '2026-12-22 10.30.00', { 'transcript.json': '{"lines":[{"te' });
    save(root, '2026-12-22 11.30.00', { 'transcript.json': { lines: [] } });
    const list = await new History().list([root]);
    expect(list.map((m) => m.text)).toEqual(['none', 'missing', 'missing']);
    expect(list[2].startedAt).toBe(new Date(2026, 11, 22, 9, 30).getTime());
  });

  it('leaves out lines it cannot show', async () => {
    const dir = save(work(), '2026-12-22 09.30.00', { 'transcript.json': { lines: [null, { text: 5 }, line(0, null, 'Hello there')] } });
    expect((await readMeeting(dir))!.lines).toEqual([line(0, null, 'Hello there')]);
  });

  it("has the call app's title, and the minutes' one only without it", async () => {
    const root = work();
    const read = async (name: string, callTitle: unknown) => (await readMeeting(save(root, name, { 'transcript.json': { callTitle, lines: [] }, 'minutes.json': { title: 'Login page' } })))!.title;
    expect(await read('2026-12-22 09.30.00', 'Weekly sync')).toBe('Weekly sync');
    expect(await read('2026-12-22 10.30.00', null)).toBe('Login page');
    expect(await read('2026-12-22 11.30.00', 5)).toBe('Login page');
  });

  it('notices new minutes and deleted folders', async () => {
    const root = work();
    const dir = save(root, '2026-12-22 09.30.00', { 'transcript.json': { lines: [line(0, null, 'Hello there')] } });
    const history = new History();
    expect((await history.list([root]))[0]).toMatchObject({ title: null, about: 'Hello there' });
    save(root, '2026-12-22 09.30.00', { 'minutes.json': { title: 'Login page' } });
    expect((await history.list([root]))[0].title).toBe('Login page');
    rmSync(dir, { recursive: true });
    expect(await history.list([root])).toEqual([]);
    expect(await readMeeting(dir)).toBeNull();
  });

  it('reads the time from a folder name only when it is one', () => {
    expect(folderTime('2026-12-24 16.05.09')).toBe(new Date(2026, 11, 24, 16, 5, 9).getTime());
    expect(folderTime('Budget 2026')).toBeNull();
  });
});

describe('when, in words', () => {
  const now = new Date(2027, 0, 2, 0, 30).getTime();
  it('days', () => {
    expect(day(new Date(2027, 0, 2, 0, 5).getTime(), now)).toBe('Today');
    expect(day(new Date(2027, 0, 1, 0, 0).getTime(), now)).toBe('Yesterday');
    expect(day(new Date(2026, 11, 24, 16).getTime(), now)).toBe('Thursday, December 24, 2026');
    expect(day(new Date(2027, 2, 1).getTime(), new Date(2027, 2, 30).getTime())).toBe('Monday, March 1');
  });
  it('lengths and people', () => {
    expect([20_000, 32 * 60_000, 60 * 60_000, 95 * 60_000].map(length)).toEqual(['Under 1 min', '32 min', '1 h', '1 h 35 min']);
    expect(names([])).toBe('');
    expect(names(['You'])).toBe('Only you');
    expect(names(['You', 'Priya Shah'])).toBe('Priya Shah and you');
    expect(names(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c and 2 more');
  });
});
