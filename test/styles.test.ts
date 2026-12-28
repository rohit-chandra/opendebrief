import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { Agents } from '../src/main/agents';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MinutesWriter } from '../src/main/minutes';
import { keptNotes, minutesMarkdown, namedAsBefore, styleNotes, readNotes, renamed, type Meeting, type Minutes } from '../src/minutes/minutes';
import { modelFile, modelOf } from '../src/minutes/model';
import { guess, LAYOUTS, STYLES, type Style } from '../src/minutes/styles';
import type { Line } from '../src/types';

const line = (speaker: string | null, text: string, i: number): Line => ({ track: speaker ? 'them' : 'me', speaker, startMs: i * 5000, endMs: i * 5000 + 4000, text });
const lines = [
  line('Priya Shah', 'yesterday I finished the new sign in page and today I write the tests for it', 0),
  line('Tom Berg', 'I still have no access to the billing database so I am blocked on the report', 1),
  line(null, 'I will ask Ken to give you access right after this call', 2),
  line('Tom Berg', 'the offer is higher than what we had in mind', 3),
];
const meeting: Meeting = { lines, people: ['You', 'Priya Shah', 'Tom Berg'], me: 'Sam Lee', notes: [] };
const task = { text: 'Ask Ken to give Tom access', owner: 'You', due: 'right after this call', line: 2 };
const standup: Minutes = {
  title: 'Standup', summary: 'S', decisions: [], tasks: [task], style: 'standup',
  notes: { standup: [[{ text: 'Priya Shah finished the new sign in page', line: 0 }], [{ text: 'Tom Berg has no access to the billing database', line: 1 }]] },
};

it('takes a style from the name of the call, and only from a clear one', () => {
  const by = (s: Style, ...names: string[]) => names.forEach((n) => expect([n, guess(n)]).toEqual([n, s]));
  by('standup', 'Daily standup', 'Team Stand-up', 'Platform stand up');
  by('one', '1:1 Sam / Priya', 'Sam <> Priya 1-1', 'One-on-one with Tom', '1 on 1');
  by('interview', 'Interview: Lena Fischer', 'Second interview with Marcus');
  by('client', 'Client call with Brightwater', 'Customer kick-off');
  by('general', '', 'Release planning', 'Interview debrief', 'Interview training', 'Client contract, internal', 'Plan for 11:15', 'Version 1.1 review');
});

describe('the notes a model gives', () => {
  const n = (line: number, text: string) => ({ line, text });
  it('stay under the narrower heading when two have them, unless the second list is a copy', () => {
    const [wants, worries] = keptNotes([[n(4, 'Tom Berg says the offer is higher than what they had in mind')], [n(4, 'Tom Berg worries that the offer is higher than what they had in mind')]], meeting, [0, 4]);
    expect([wants.length, worries.length]).toEqual([0, 1]);
    const all = [n(1, 'Priya Shah finished the sign in page'), n(2, 'Tom Berg has no access to the billing database'), n(4, 'The offer is higher than expected')];
    expect(keptNotes([all, all], meeting, [0, 4]).map((l) => l.length)).toEqual([3, 0]);
  });
  it('are dropped when it says one sentence again and again', () => {
    expect(keptNotes([[n(1, 'Tom wants it in three weeks'), n(2, 'Tom wants it in three weeks.'), n(3, 'Tom wants it in three weeks'), n(4, 'The offer is higher than they had in mind')]], meeting, [0, 4])[0].map((x) => x.line)).toEqual([3]);
  });
  it('leave out the last one when it was cut off', () => {
    expect(readNotes('[1] Priya asked for a tour.\n[2] Tom asked').map((x) => x.line)).toEqual([1]);
    expect(readNotes('[1] Priya asked for a tour\n[2] Tom asked for the price')).toHaveLength(2);
    expect(readNotes('none')).toEqual([]);
  });
  it('get the line that has their words, although it does not have the name', () => {
    expect(keptNotes([[n(2, 'Priya Shah finished the new sign in page')]], meeting, [0, 4])[0][0].line).toBe(0);
  });
});

it('puts a standup under each person, and other styles under their headings', () => {
  const md = minutesMarkdown(standup, lines);
  expect(md).toContain('## Person by person\n\n### Priya Shah\n\n**Done**\n\n- Priya Shah finished the new sign in page (Priya Shah, 00:00)');
  expect(md).toContain('### You\n\n**Next**\n\n- [ ] Ask Ken to give Tom access');
  expect(md).not.toContain('## Tasks');
  // the notes are still to be written: the tasks stand as always
  expect(minutesMarkdown({ ...standup, notes: {} }, lines)).toContain('## Tasks\n\n### You');
  const client = minutesMarkdown({ ...standup, style: 'client', notes: { client: [[], [{ text: 'The price is too high', line: 3 }], []] } }, lines);
  expect(client).toContain('## Concerns\n\n- The price is too high (Tom Berg, 00:15)\n\n## Tasks');
  expect(client).not.toContain('## What they want');
  // a summary from before there were styles
  expect(styleNotes({ title: '', summary: '', tasks: [], decisions: [] })).toEqual([]);
});

it('changes a corrected name in the notes too, and takes it back', () => {
  const change = { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true };
  const now = renamed(standup, change);
  expect(now.notes!.standup![0][0].text).toBe('Ana Ruiz finished the new sign in page');
  expect(namedAsBefore(now, standup)).toEqual(standup);
});

it('keeps your own notes beside those of the style', () => {
  const both: Minutes = { ...standup, points: [{ ms: 100, note: 'sign in', text: 'Priya Shah finished it', line: 0 }] };
  const now = renamed(both, { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true });
  expect(now.points![0]).toMatchObject({ note: 'sign in', text: 'Ana Ruiz finished it' });
  expect(namedAsBefore(now, both)).toEqual(both);
  const text = minutesMarkdown(both, lines);
  expect(text.indexOf('## Your notes')).toBeGreaterThan(0);
  expect(text.indexOf('## Person by person')).toBeGreaterThan(text.indexOf('## Your notes'));
});

// each test starts several processes, one after the other, which takes a busy computer more than the usual 5 seconds
describe('another style for a meeting', { timeout: 60_000 }, () => {
  // gives each heading a note with the style's name. It says what it was asked to do, and takes a moment. For an interview that is
  // long, so that one can be stopped before it is done, also by a computer whose disk is slow
  const writer = `process.on('message', (m) => setTimeout(() => {
    require('node:fs').appendFileSync(process.argv[1] + '.log', m.style + (m.only ? ' only' : '') + '\\n');
    const notes = Array(${JSON.stringify(Object.fromEntries(STYLES.map((s) => [s, LAYOUTS[s].headings.length])))}[m.style]).fill([{ text: 'Priya Shah: ' + m.style, line: 0 }]);
    process.send(m.only ? { t: 'notes', ms: 1, notes } : { t: 'done', ms: 1, minutes: { title: 'T', summary: 'S', decisions: [], tasks: [${JSON.stringify(task)}], style: m.style, notes: { [m.style]: notes } } }, () => process.exit());
  }, m.style === 'interview' ? 15_000 : 150))`;
  const setup = () => {
    const root = mkdtempSync(join(tmpdir(), 'od-styles-'));
    const script = join(root, 'writer.cjs');
    writeFileSync(script, writer);
    writeFileSync(modelFile(root, modelOf('low')), '');
    let kept: { waiting: string[]; styles: [string, Style][] } = { waiting: [], styles: [] };
    const open = () => new MinutesWriter({ agents: new Agents({ data: '/none', command: '', changed: () => {} }), root, tier: null, script, ...kept, myName: () => '', save: (waiting, _tier, styles) => (kept = { waiting, styles }), fetch: () => Promise.reject(new Error('no network')), words: String, changed: () => {} });
    const add = (name: string, callTitle: string | null) => {
      const d = join(root, name);
      mkdirSync(d);
      writeFileSync(join(d, 'transcript.json'), JSON.stringify({ callTitle, lines }));
      return d;
    };
    const did = () => readFileSync(`${script}.log`, 'utf8').trim().split('\n');
    return { w: open(), open, add, did, kept: () => kept };
  };
  const minutes = (w: MinutesWriter, d: string) => {
    const m = w.show(d).meeting;
    return m?.step === 'done' ? m : null;
  };
  const ready = (w: MinutesWriter, d: string) => vi.waitFor(() => expect(minutes(w, d) && !minutes(w, d)!.more).toBe(true), 20_000);

  it('writes only its notes, keeps the ones from before, and is remembered for the call', async () => {
    const { w, open, add, did, kept } = setup();
    const a = add('a', 'Platform sync');
    w.add(a);
    expect(w.show(a).style).toBe('general');
    await ready(w, a);
    w.pick(a, 'standup');
    // the rest stays on the screen
    expect(minutes(w, a)).toMatchObject({ minutes: { style: 'standup', tasks: [task] }, more: { step: 'writing' } });
    await ready(w, a);
    expect(readFileSync(join(a, 'minutes.md'), 'utf8')).toContain('## Person by person');
    w.pick(a, 'general');
    expect(minutes(w, a)!.more).toBeUndefined();
    w.pick(a, 'standup');
    expect(minutes(w, a)!.more).toBeUndefined();
    expect(did()).toEqual(['general', 'standup only']);
    expect(kept()).toEqual({ waiting: [], styles: [['platform sync', 'standup']] });
    // the next call with that name, after the app was closed
    const later = open();
    const b = add('b', 'Platform Sync');
    later.add(b);
    expect(later.show(b).style).toBe('standup');
    await ready(later, b);
    expect(did()).toEqual(['general', 'standup only', 'standup']);
  });

  it('can be picked while the summary or another style is being written', async () => {
    const { w, add, did } = setup();
    const a = add('a', null);
    w.add(a);
    w.pick(a, 'one');
    await ready(w, a);
    expect(minutes(w, a)!.minutes).toMatchObject({ style: 'one', tasks: [task] });
    expect(did()).toEqual(['general', 'one only']);
    w.pick(a, 'interview');
    w.pick(a, 'client');
    await ready(w, a);
    expect(Object.keys(minutes(w, a)!.minutes.notes!)).toEqual(['general', 'one', 'client']);
    expect(did()).toEqual(['general', 'one only', 'client only']);
    // back to one that needs nothing while the writer is at work
    w.pick(a, 'interview');
    w.pick(a, 'general');
    await vi.waitFor(() => expect(minutes(w, a)!.more).toBeUndefined());
    w.add(a);
    await ready(w, a);
    expect(did().at(-1)).toBe('general');
  });

  it('goes on after a recording, and after the app was closed', async () => {
    const { w, open, add, did, kept } = setup();
    const a = add('a', null);
    w.add(a);
    await ready(w, a);
    w.pick(a, 'client');
    w.hold('recording');
    await vi.waitFor(() => expect(minutes(w, a)!.more).toEqual({ step: 'waiting' }), 20_000);
    expect(kept().waiting).toEqual([a]);
    const later = open();
    later.next();
    await ready(later, a);
    expect(minutes(later, a)!.minutes.notes!.client).toHaveLength(3);
    expect(did()).toEqual(['general', 'client only']);
  });

  it('gets a name that was corrected meanwhile, and the old one when that is taken back', async () => {
    const { w, add } = setup();
    const a = add('a', null);
    w.add(a);
    await ready(w, a);
    w.pick(a, 'one');
    const change = { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true };
    w.correct(a, change, lines, lines);
    await ready(w, a);
    expect(minutes(w, a)!.minutes.notes!.one![0][0].text).toBe('Ana Ruiz: one');
    // those notes have the new name only, so they are written again
    w.undo(a, change, lines, lines);
    expect(minutes(w, a)!.more).toBeDefined();
    await ready(w, a);
    expect(minutes(w, a)!.minutes.notes!.one![0][0].text).toBe('Priya Shah: one');
  });
});
