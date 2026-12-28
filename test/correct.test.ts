import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Agents } from '../src/main/agents';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanName, setSpeakers, speakerFor, suggestions } from '../src/main/correct';
import { MinutesWriter } from '../src/main/minutes';
import { answer, soundsIn } from '../src/main/sound';
import { minutesMarkdown, renamed, type Correction, type Minutes } from '../src/minutes/minutes';
import { markdown, speakerLabel } from '../src/transcript';
import type { Line } from '../src/types';

const line = (startMs: number, text: string, more: Partial<Line> = {}): Line => ({ track: 'them', startMs, endMs: startMs + 1000, speaker: null, text, ...more });
const LINES = [line(0, 'Hello.', { voice: 1 }), line(2000, 'I will send it.', { voice: 2 }), line(4000, 'Good.', { track: 'me' }), line(6000, 'And $& test it.', { voice: 2 })];
const MINUTES: Minutes = {
  title: 'Speaker 2 sends it',
  summary: 'Speaker 2 and Speaker 20 agreed.',
  decisions: [{ text: 'Speaker 2 sends it.', line: 1 }],
  tasks: [{ text: 'Send it', owner: 'Speaker 2', due: null, line: 1 }, { text: 'Test it with Speaker 2', owner: 'Speaker 2', due: null, line: 3 }, { text: 'Rest', owner: null, due: null, line: 0 }],
};
function meeting(lines = LINES, minutes?: Minutes): string {
  const dir = join(mkdtempSync(join(tmpdir(), 'od-')), 'm');
  mkdirSync(dir);
  writeFileSync(join(dir, 'transcript.json'), JSON.stringify({ callTitle: 'Sync', later: 1, lines: lines.map((l) => ({ ...l, mood: 'x' })) }));
  writeFileSync(join(dir, 'transcript.md'), markdown('Sync', lines));
  if (minutes) {
    writeFileSync(join(dir, 'minutes.json'), JSON.stringify(minutes));
    writeFileSync(join(dir, 'minutes.md'), minutesMarkdown(minutes, lines));
  }
  return dir;
}
const read = (dir: string, name: string) => readFileSync(join(dir, name), 'utf8');

describe('a corrected name', () => {
  it('is made fit to save, and yours is "You"', () => {
    expect(cleanName('  Priya\n Shah ', 'Sam Lee')).toBe('Priya Shah');
    expect(cleanName('Priya | Acme', '')).toBe('Priya Acme');
    expect([cleanName('sam lee', 'Sam Lee'), cleanName('you', '')]).toEqual(['You', 'You']);
    expect([cleanName(' \t', ''), cleanName(5, ''), cleanName('', '')]).toEqual([null, null, null]);
  });

  it('goes into both files, and leaves everything else in them alone', () => {
    const dir = meeting();
    writeFileSync(join(dir, 'transcript.md'), `${read(dir, 'transcript.md')}\nMy own note\n`);
    const now = setSpeakers(dir, LINES, new Map([[1, 'Ana $& Ruiz'], [3, 'Ana $& Ruiz']]));
    expect(now.map(speakerLabel)).toEqual(['Speaker 1', 'Ana $& Ruiz', 'You', 'Ana $& Ruiz']);
    const saved = JSON.parse(read(dir, 'transcript.json'));
    expect(saved).toMatchObject({ callTitle: 'Sync', later: 1 });
    expect(saved.lines[1]).toEqual({ ...LINES[1], speaker: 'Ana $& Ruiz', mood: 'x' });
    expect(read(dir, 'transcript.md')).toBe(`${markdown('Sync', now)}\nMy own note\n`);
    // and back
    expect(setSpeakers(dir, now, new Map([[1, null], [3, null]])).map(speakerLabel)).toEqual(LINES.map(speakerLabel));
    expect(read(dir, 'transcript.md')).toBe(`${markdown('Sync', LINES)}\nMy own note\n`);
  });

  it('works on the microphone too, when somebody else spoke there', () => {
    const dir = meeting();
    const [now] = [setSpeakers(dir, LINES, new Map([[2, speakerFor(LINES[2], 'Tom Berg')], [0, speakerFor(LINES[0], 'You')]]))];
    expect(now.map(speakerLabel)).toEqual(['You', 'Speaker 2', 'Tom Berg', 'Speaker 2']);
    expect(speakerFor(now[2], 'You')).toBeNull();
  });

  it('is refused when the file no longer has the lines in the window, and needs no transcript.md', () => {
    const dir = meeting(LINES.slice(1));
    expect(() => setSpeakers(dir, LINES, new Map([[1, 'Ana']]))).toThrow('changed by another program');
    expect(read(dir, 'transcript.json')).not.toContain('Ana');
    const other = meeting();
    rmSync(join(other, 'transcript.md'));
    setSpeakers(other, LINES, new Map([[1, 'Ana']]));
    expect(() => read(other, 'transcript.md')).toThrow();
  });

  it('is offered from those heard and those in the call', () => {
    expect(suggestions([...LINES, line(0, '', { speaker: 'Tom' }), line(0, '')], ['Ana', 'Tom'])).toEqual(['You', 'Tom', 'Ana']);
  });
});

describe('the minutes after a correction', () => {
  it('move the tasks from corrected lines, and the name in texts only when nobody has it any more', () => {
    const one = renamed(MINUTES, { from: 'Speaker 2', to: 'Ana', lines: [1], all: false });
    expect(one.tasks.map((t) => t.owner)).toEqual(['Ana', 'Speaker 2', null]);
    expect(one.summary).toBe(MINUTES.summary);
    const all = renamed(MINUTES, { from: 'Speaker 2', to: 'Ana', lines: [1, 3], all: true });
    expect(all).toMatchObject({ title: 'Ana sends it', summary: 'Ana and Speaker 20 agreed.', decisions: [{ text: 'Ana sends it.' }], tasks: [{ owner: 'Ana' }, { owner: 'Ana', text: 'Test it with Ana' }, { owner: null }] });
    expect(renamed({ ...MINUTES, summary: 'The Other side and A.B. (x)' }, { from: 'Other side', to: 'Ana', lines: [1], all: true }).summary).toContain('Other side');
    expect(renamed({ ...MINUTES, summary: 'A.B. (x) met AxB' }, { from: 'A.B. (x)', to: 'Ana', lines: [1], all: true }).summary).toBe('Ana met AxB');
  });

  const writer = (waiting: string[] = []) => new MinutesWriter({ agents: new Agents({ data: '/none', command: '', changed: () => {} }), root: '/none', tier: null, script: '', waiting, myName: () => '', save: () => {}, fetch: () => Promise.reject(new Error()), words: String, changed: () => {} });
  const change = (): Correction => ({ from: 'Speaker 2', to: 'Ana', lines: [1, 3], all: true });

  it('are saved, and undone without losing what was added meanwhile', () => {
    const dir = meeting(LINES, MINUTES);
    const w = writer();
    w.show(dir);
    const c = change();
    const now = setSpeakers(dir, LINES, new Map([[1, 'Ana'], [3, 'Ana']]));
    expect(w.correct(dir, c, LINES, now)).toBe(true);
    expect(JSON.parse(read(dir, 'minutes.json')).tasks[0].owner).toBe('Ana');
    expect(read(dir, 'minutes.md')).toContain('### Ana');
    expect(read(dir, 'minutes.md')).not.toContain('Speaker 2,');
    const shown = w.show(dir).meeting;
    if (shown?.step === 'done') Object.assign(shown.minutes.tasks[0], { ticket: 'OD-1' });
    w.undo(dir, c, now, LINES);
    const back = JSON.parse(read(dir, 'minutes.json'));
    expect(back).toEqual({ ...MINUTES, tasks: [{ ...MINUTES.tasks[0], ticket: 'OD-1' }, ...MINUTES.tasks.slice(1)] });
  });

  it('keep a minutes.md that its owner has changed', () => {
    const dir = meeting(LINES, MINUTES);
    const ticked = read(dir, 'minutes.md').replace('- [ ]', '- [x]');
    writeFileSync(join(dir, 'minutes.md'), ticked);
    const w = writer();
    w.show(dir);
    expect(w.correct(dir, change(), LINES, LINES)).toBe(false);
    expect(read(dir, 'minutes.md')).toBe(ticked);
    expect(JSON.parse(read(dir, 'minutes.json')).tasks[0].owner).toBe('Ana');
  });

  it('wait, when there are none yet', () => {
    const dir = meeting();
    const w = writer([dir]);
    w.show(dir);
    expect(w.correct(dir, change(), LINES, LINES)).toBe(true);
    expect(w.show(dir).meeting).toEqual({ step: 'waiting' });
  });

  /** a stand-in for the process with the model: it answers with MINUTES after a moment, in the names it was given */
  it('get the names corrected while they were being written, and lose those taken back', async () => {
    const script = join(mkdtempSync(join(tmpdir(), 'od-')), 'writer.cjs');
    writeFileSync(script, `process.on('message', ({ meeting }) => setTimeout(() => {
      const l = meeting.lines[1]; const who = l.speaker ?? 'Speaker 2';
      process.send({ t: 'done', ms: 1, minutes: { title: who, summary: who, decisions: [], tasks: [{ text: 'Send it', owner: who, due: null, line: 1 }] } }, () => process.exit(0));
    }, 400));`);
    const long = LINES.map((l) => ({ ...l, text: `${l.text} one two three four five six seven eight nine ten` }));
    const run = async (act: (w: MinutesWriter, dir: string, c: Correction) => void | Promise<void>) => {
      const dir = meeting(long);
      const w = new MinutesWriter({ agents: new Agents({ data: '/none', command: '', changed: () => {} }), root: '/none', tier: null, script, waiting: [], myName: () => '', save: () => {}, fetch: () => Promise.reject(new Error()), words: String, changed: () => {} });
      w.state.using = 'medium';
      w.show(dir);
      w.add(dir);
      expect(w.show(dir).meeting?.step).toBe('writing');
      await act(w, dir, change());
      for (let i = 0; i < 100 && w.show(dir).meeting?.step !== 'done'; i++) await new Promise((r) => setTimeout(r, 50));
      return { owner: JSON.parse(read(dir, 'minutes.json')).tasks[0].owner, md: read(dir, 'minutes.md') };
    };
    const ana = new Map([[1, 'Ana'], [3, 'Ana']]);
    const none = new Map([[1, null], [3, null]]);
    const got = await run((w, dir, c) => void w.correct(dir, c, long, setSpeakers(dir, long, ana)));
    expect(got.owner).toBe('Ana');
    expect(got.md).not.toContain('Speaker 2');
    const undone = await run((w, dir, c) => {
      const now = setSpeakers(dir, long, ana);
      w.correct(dir, c, long, now);
      w.undo(dir, c, now, setSpeakers(dir, now, none));
    });
    expect(undone.owner).toBe('Speaker 2');
    // corrected before the writer read the transcript, taken back while it writes: it starts again
    const again = await run((w, dir, c) => {
      const now = setSpeakers(dir, long, ana);
      w.hold('recording');
      w.release('recording');
      return new Promise<void>((r) => setTimeout(() => {
        w.undo(dir, c, now, setSpeakers(dir, now, none));
        r();
      }, 200));
    });
    expect(again.owner).toBe('Speaker 2');
  });

  it('lose a name that is taken back when the writer has answered but not yet ended', async () => {
    const script = join(mkdtempSync(join(tmpdir(), 'od-')), 'writer.cjs');
    writeFileSync(script, `process.on('message', ({ meeting }) => {
      const who = meeting.lines[1].speaker ?? 'Speaker 2';
      process.send({ t: 'done', ms: 1, minutes: { title: who, summary: who, decisions: [], tasks: [{ text: 'Send it', owner: who, due: null, line: 1 }] } }, () => setTimeout(() => process.exit(0), 1000));
    });`);
    const long = LINES.map((l) => ({ ...l, text: `${l.text} one two three four five six seven eight nine ten` }));
    const dir = meeting(long);
    const now = setSpeakers(dir, long, new Map([[1, 'Ana'], [3, 'Ana']]));
    const w = new MinutesWriter({ agents: new Agents({ data: '/none', command: '', changed: () => {} }), root: '/none', tier: null, script, waiting: [], myName: () => '', save: () => {}, fetch: () => Promise.reject(new Error()), words: String, changed: () => {} });
    w.state.using = 'medium';
    w.add(dir);
    const until = async (what: () => boolean) => {
      for (let i = 0; i < 200 && !what(); i++) await new Promise((r) => setTimeout(r, 20));
    };
    await until(() => existsSync(join(dir, 'log.txt')) && read(dir, 'log.txt').includes('written in'));
    expect(w.show(dir).meeting?.step).toBe('writing');
    w.undo(dir, change(), now, setSpeakers(dir, now, new Map([[1, null], [3, null]])));
    await until(() => w.show(dir).meeting?.step === 'done');
    expect(JSON.parse(read(dir, 'minutes.json')).tasks[0].owner).toBe('Speaker 2');
  });
});

describe('the sound of a meeting', () => {
  it('gives the pieces the player asks for, of the open meeting only', async () => {
    const dir = meeting();
    writeFileSync(join(dir, 'them.ogg'), Buffer.alloc(1_500_000, 7));
    expect(soundsIn(dir)).toEqual({ me: false, them: true });
    const get = async (url: string, range: string | null, from: string | undefined = dir) => {
      const r = await answer(from, url, range);
      return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength];
    };
    expect(await get('sound://them/?meeting=1', null)).toEqual([206, 'bytes 0-1499999/1500000', 1_500_000]);
    expect(await get('sound://them/', 'bytes=1400000-')).toEqual([206, 'bytes 1400000-1499999/1500000', 100_000]);
    expect(await get('sound://them/', 'bytes=10-19')).toEqual([206, 'bytes 10-19/1500000', 10]);
    expect((await get('sound://them/', 'bytes=1500000-'))[0]).toBe(416);
    expect((await get('sound://me/', null))[0]).toBe(404);
    expect((await answer(undefined, 'sound://them/', null)).status).toBe(404);
    expect((await get('sound://settings/../../x', null))[0]).toBe(404);
  });
});
