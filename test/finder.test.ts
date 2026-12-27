import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Finder, type Going } from '../src/main/find';
import { History } from '../src/main/history';
import type { Line } from '../src/types';

const line = (startMs: number, speaker: string, text: string): Line => ({ track: 'them', startMs, endMs: startMs + 2000, speaker, text });
/** says the first passage back, a moment later */
const SCRIPT = `process.on('message', (m) => {
  if (m.t === 'aim') setTimeout(() => process.send({ t: 'aim', id: m.id, text: 'words: price' }), 30);
  if (m.t === 'answer') {
    const line = /\\[1\\][^\\n]*?: (.*)/.exec(m.prompt)?.[1] ?? 'nothing';
    setTimeout(() => process.send({ t: 'done', id: m.id, text: line + ' [1]' }), 30);
  }
});`;

const open: Finder[] = [];
afterEach(() => open.splice(0).forEach((f) => f.close()));

async function make() {
  const root = mkdtempSync(join(tmpdir(), 'od-'));
  const script = join(root, 'answerer.cjs');
  writeFileSync(script, SCRIPT);
  const save = (name: string, at: string, lines: Line[]) => {
    const dir = join(root, 'meetings', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'transcript.json'), JSON.stringify({ startedAt: at, lines }));
    return dir;
  };
  const may = save('a', '2026-12-01T10:00:00Z', [line(0, 'Ana', 'The price is forty dollars from May.')]);
  const june = save('b', '2026-12-02T10:00:00Z', [line(0, 'Ken', 'The price is fifty dollars from June.')]);
  const now = { going: null as Going | null, able: true };
  const finder = new Finder({ script, model: () => 'model', hold: () => {}, release: () => {}, waiting: () => false, changed: () => {}, going: () => now.going, able: () => now.able });
  open.push(finder);
  await finder.open(await new History().list([join(root, 'meetings')]));
  const step = (s: string) => vi.waitFor(() => expect(finder.state.answer?.step).toBe(s), { timeout: 5000 });
  const from = () => [...new Set(finder.state.answer!.said.flatMap((s) => s.from.map((f) => f.dir)))];
  return { finder, now, may, june, step, from };
}
const call = (dir: string): Going => ({ dir, startedAt: Date.now(), title: null, lines: [line(0, 'Tom', 'The price is sixty dollars for now.')], notes: [] });

describe('questions', () => {
  it('about one meeting are answered from that one only', async () => {
    const { finder, may, june, step, from } = await make();
    finder.ask('What is the price?', 'meeting', may);
    await step('done');
    expect(from()).toEqual([may]);
    finder.ask('What is the price?', 'meeting', june);
    await step('done');
    expect(from()).toEqual([june]);
  });
  it('are not answered from a meeting that was deleted', async () => {
    const { finder, may, june, step, from } = await make();
    finder.ask('What is the price?', 'meeting', may);
    await step('done');
    finder.gone(june);
    expect(from()).toEqual([may]);
    finder.gone(may);
    expect(finder.state.answer).toBeNull();
    // while all of them are being read
    finder.ask('What is the price in June?');
    const left = (await new History().list([dirname(june)])).filter((m) => m.dir !== june);
    await finder.open(left);
    finder.gone(june);
    await step('done');
    expect(from()).toEqual([may]);
  });
  it('about the call are answered from what was said so far', async () => {
    const { finder, now, step, from } = await make();
    now.going = call('/now');
    finder.ask('What is the price?', 'call', '/now');
    await step('done');
    expect(from()).toEqual(['/now']);
  });
  it('wait for the end of the call when the computer has no room for them', async () => {
    const { finder, now, may, step, from } = await make();
    finder.ask('What is the price?', 'meeting', may);
    now.going = call('/now');
    now.able = false;
    finder.yield();
    expect(finder.state.answer).toMatchObject({ step: 'later', question: 'What is the price?' });
    // the person goes to another page meanwhile
    finder.leave();
    expect(finder.state.answer).not.toBeNull();
    now.going = null;
    now.able = true;
    finder.resume();
    await step('done');
    expect(from()).toEqual([may]);
    finder.leave();
    expect(finder.state.answer).toBeNull();
  });
  it('are put off when the live text falls behind', async () => {
    const { finder, now } = await make();
    now.going = call('/now');
    finder.ask('What is the price?', 'call', '/now');
    finder.spare();
    expect(finder.state.answer?.step).toBe('later');
  });
});

describe('search', () => {
  it('can be only in some meetings, and is repeated when the list changes', async () => {
    const { finder, may } = await make();
    await finder.search('price');
    expect(finder.state.results!.meetings).toHaveLength(2);
    await finder.search('price', new Set([may]));
    expect(finder.state.results!.meetings.map((m) => m.dir)).toEqual([may]);
    await finder.open([]);
    expect(finder.state.results!.meetings).toEqual([]);
  });
});
