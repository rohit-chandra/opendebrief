import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MinutesWriter } from '../src/main/minutes';
import { byPerson, kept, minutesMarkdown, once, parts, readDecisions, readSummary, readTasks, tasksPrompt, tooShort, type Meeting } from '../src/minutes/minutes';
import { modelFile, modelOf } from '../src/minutes/model';
import type { Line } from '../src/types';

const line = (speaker: string | null, text: string, i = 0): Line => ({ track: speaker === 'You' ? 'me' : 'them', speaker: speaker === 'You' ? null : speaker, startMs: i * 5000, endMs: i * 5000 + 4000, text });
const lines = [line('Priya Shah', 'I will write the release notes by Friday'), line('You', 'Let me check the backup logs', 1), line(null, 'somebody should book the room', 2), line('Tom Berg', 'we agree to release on Monday', 3)];
const meeting: Meeting = { lines, people: ['You', 'Priya Shah', 'Tom Berg'], me: 'Sam Lee' };

describe('what the model answers', () => {
  it('is read line by line, and lines in another form are left out', () => {
    expect(readTasks('[1] Priya Shah | Write the notes | by friday\n[2] You | Check the logs | -\nHope this helps!')).toEqual([
      { line: 1, owner: 'Priya Shah', text: 'Write the notes', due: 'by friday' },
      { line: 2, owner: 'You', text: 'Check the logs', due: '-' },
    ]);
    expect(readTasks('none')).toEqual([]);
    expect(readDecisions('[4] Release on Monday')).toEqual([{ line: 4, text: 'Release on Monday' }]);
    expect(readSummary('Title: **Release plan**\nThe team met.\nIt ended well.')).toEqual({ title: 'Release plan', summary: 'The team met. It ended well.' });
  });

  it('is kept only when it can be traced to the transcript', () => {
    const task = (line: number, owner: string, due: string) => ({ line, owner, due, text: 'Do it' });
    const { tasks, decisions } = kept({ title: '', summary: '', tasks: [task(1, 'Priya Shah', 'by Friday'), task(2, 'You', 'tomorrow'), task(3, 'nobody', '-'), task(9, 'You', '-'), task(4, 'Somebody Else', '-')], decisions: [{ line: 4, text: 'Release on Monday' }, { line: 0, text: 'No' }] }, meeting, [0, 4]);
    // a day nobody said, a line that isn't there, and a person who wasn't
    expect(tasks.map((t) => [t.line, t.owner, t.due])).toEqual([[0, 'Priya Shah', 'by Friday'], [1, 'You', null], [2, null, null], [3, null, null]]);
    expect(decisions).toEqual([{ text: 'Release on Monday', line: 3 }]);
  });

  it('gets the line that has its words when the model names another one, and only then', () => {
    const said = [line('Priya Shah', 'Good morning. I still see a problem with the payment form'), line('Tom Berg', 'The database backup failed twice this week, so somebody should look at it', 1), line('You', 'I can take that', 2)];
    const from = (n: number, text: string) => kept({ title: '', summary: '', decisions: [], tasks: [{ line: n, owner: 'nobody', due: '-', text }] }, { ...meeting, lines: said }, [0, 3]).tasks[0].line;
    expect(from(1, 'Look at the database backup')).toBe(1);
    // the line where somebody takes a task often doesn't name it, and a line that has some of the words keeps it
    expect(from(3, 'Repair the payment page tomorrow')).toBe(2);
    expect(from(1, 'Fix the payment form')).toBe(0);
  });

  it('says the same thing once', () => {
    const t = (text: string, line: number, owner: string | null = 'You') => ({ text, line, owner, due: null });
    expect(once([t('Check the backup logs', 4), t('Check the logs of the backup', 4), t('Book a room', 2), t('Book a room', 2, 'Tom Berg')]).map((x) => [x.line, x.owner])).toEqual([[2, 'You'], [2, 'Tom Berg'], [4, 'You']]);
    // two ways to say one task, from one line: the fuller one stays
    expect(once([t('Take the payment form', 1), t('Fix the payment form', 1)]).map((x) => x.text)).toEqual(['Fix the payment form']);
    expect(once([t('Update the plan', 1), t('Send the new plan to Tom', 1)])).toHaveLength(2);
  });
});

it('a long meeting is cut into parts that share a few lines and miss none', () => {
  const long = Array.from({ length: 100 }, (_, i) => line('Priya Shah', `line ${i} `.repeat(5), i));
  const cut = parts(long, 1000);
  expect(cut.length).toBeGreaterThan(3);
  expect(cut[0][0]).toBe(0);
  expect(cut.at(-1)![1]).toBe(100);
  for (let i = 1; i < cut.length; i++) expect(cut[i][0]).toBe(cut[i - 1][1] - 3);
  expect(parts(lines, 1000)).toEqual([[0, 4]]);
  // one line longer than a part still moves on
  expect(parts([line('You', 'x'.repeat(3000)), ...long.slice(0, 5)], 1000).at(-1)![1]).toBe(6);
  expect(tasksPrompt(meeting, [1, 3])).toContain('[2] You: Let me check the backup logs\n[3] Other side: somebody');
});

it('puts tasks under each person, you first and those without an owner last', () => {
  const t = (owner: string | null, line: number) => ({ text: `Task ${line}`, owner, due: line ? null : 'by Friday', line });
  const tasks = [t('Priya Shah', 0), t(null, 2), t('You', 1)];
  expect(byPerson(tasks).map((p) => p.owner)).toEqual(['You', 'Priya Shah', null]);
  const md = minutesMarkdown({ title: 'Release', summary: 'We met.', decisions: [], tasks }, lines);
  expect(md).toContain('### Priya Shah\n\n- [ ] Task 0 (by Friday)\n  > "I will write the release notes by Friday" Priya Shah, 00:00');
  expect(md).toContain('### No owner yet');
});

describe('the queue', () => {
  const setup = (writer: string) => {
    const root = mkdtempSync(join(tmpdir(), 'od-minutes-'));
    const script = join(root, 'writer.cjs');
    writeFileSync(script, writer);
    writeFileSync(modelFile(root, modelOf('low')), '');
    const dir = (name: string, all = lines) => {
      const d = join(root, name);
      mkdirSync(d);
      writeFileSync(join(d, 'transcript.json'), JSON.stringify({ lines: all }));
      return d;
    };
    let saved: string[] = [];
    const w = new MinutesWriter({ root, tier: null, script, waiting: [], myName: () => '', save: (x) => (saved = x), fetch: () => Promise.reject(new Error('no network')), words: String, changed: () => {} });
    return { w, dir, saved: () => saved, step: (d: string) => w.show(d).meeting?.step };
  };
  const good = `process.on('message', (m) => setTimeout(() => process.send({ t: 'done', ms: 1, minutes: { title: 'T' + m.gpu, summary: 'S', tasks: [], decisions: [] } }, () => process.exit()), 150))`;

  it('writes each meeting, and stops for a recording and starts over after it', async () => {
    const { w, dir, saved, step } = setup(good);
    expect(tooShort(lines.slice(0, 2))).toBe(true);
    const talk = [...lines, line('You', 'word '.repeat(30), 4)];
    const [a, b, short] = [dir('a', talk), dir('b', talk), dir('short', lines.slice(0, 2))];
    w.add(a);
    expect(step(a)).toBe('writing');
    w.hold('recording');
    w.add(b);
    w.add(short);
    await vi.waitFor(() => expect(step(a)).toBe('waiting'));
    expect(saved()).toEqual([short, b, a]);
    w.release('recording');
    await vi.waitFor(() => expect([step(a), step(b), step(short)]).toEqual(['done', 'done', 'short']), 5000);
    expect(saved()).toEqual([]);
    expect(readFileSync(join(a, 'minutes.md'), 'utf8')).toContain('# Ttrue');
    // after the app was closed: a summary is found again, and a meeting without one says so
    const later = setup(good).w;
    expect(later.show(a).meeting).toEqual({ step: 'done', minutes: { title: 'Ttrue', summary: 'S', tasks: [], decisions: [] } });
    expect(later.show(dir('c', talk)).meeting).toEqual({ step: 'none' });
  });

  it('tries again without the graphics card, then says why it failed', async () => {
    const { w, dir, step } = setup(`process.on('message', (m) => process.send({ t: 'error', message: 'gpu ' + m.gpu }, () => process.exit(1)))`);
    const a = dir('a', [line('You', 'word '.repeat(30))]);
    w.add(a);
    await vi.waitFor(() => expect(step(a)).toBe('failed'), 5000);
    expect(w.show(a).meeting).toEqual({ step: 'failed', why: 'gpu false' });
  });
});
