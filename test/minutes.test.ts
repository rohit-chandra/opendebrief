import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { Agents } from '../src/main/agents';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MinutesWriter } from '../src/main/minutes';
import { besideNote, byPerson, highlightsOf, highlightsPrompt, kept, labelled, minutesMarkdown, mostPoints, moved, namedAsBefore, notesOf, once, parts, saidPrompt, pointOf, pointPrompt, readDecisions, readPoint, readSummary, readTasks, renamed, settled, stillDiscarded, stretches, SUMMARY_PROMPT, summaryPrompt, tasksPrompt, tooShort, type Meeting, type Minutes, realTasks, type Task } from '../src/minutes/minutes';
import { modelFile, modelOf } from '../src/minutes/model';
import { lineAt, withNote } from '../src/notes';
import { readNotes, saveNotes } from '../src/main/notes';
import type { Line } from '../src/types';

const line = (speaker: string | null, text: string, i = 0): Line => ({ track: speaker === 'You' ? 'me' : 'them', speaker: speaker === 'You' ? null : speaker, startMs: i * 5000, endMs: i * 5000 + 4000, text });
const lines = [line('Priya Shah', 'I will write the release notes by Friday'), line('You', 'Let me check the backup logs', 1), line(null, 'somebody should book the room', 2), line('Tom Berg', 'we agree to release on Monday', 3)];
const meeting: Meeting = { lines, people: ['You', 'Priya Shah', 'Tom Berg'], me: 'Sam Lee', notes: [] };

describe('what the model answers', () => {
  it('is read line by line, and lines in another form are left out', () => {
    expect(readTasks('[1] Priya Shah | Write the notes | by friday\n[2] You | Check the logs | -\nHope this helps!')).toEqual([
      { line: 1, owner: 'Priya Shah', text: 'Write the notes', due: 'by friday' },
      { line: 2, owner: 'You', text: 'Check the logs', due: '-' },
    ]);
    expect(readTasks('none')).toEqual([]);
    expect(readDecisions('[4] Release on Monday')).toEqual([{ line: 4, text: 'Release on Monday' }]);
    expect(readSummary('Title: **Release plan**\nThe team met.\nIt ended well.')).toEqual({ title: 'Release plan', summary: 'The team met. It ended well.' });
    // the form stopped a title that went on and on
    expect(readSummary(`${'Release plan and '.repeat(9).slice(0, 80)}\nThe team met.`)).toEqual({ title: `${'Release plan and '.repeat(4)}Release…`, summary: 'The team met.' });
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

  it('belongs to who took it, not to who brought it up', () => {
    const said = [line('Tom Berg', 'I still see a problem with the payment form'), line('You', 'I can take the payment form. I will have a fix ready by Friday', 1), line('Tom Berg', 'Can you send me the invoice?', 2), line('You', "I'll do that, and Tom, you book the room", 3)];
    const found = (...tasks: [number, string, string][]) => kept({ title: '', summary: '', decisions: [], tasks: tasks.map(([n, owner, text]) => ({ line: n, owner, due: '-', text })) }, { ...meeting, lines: said }, [0, 4]).tasks;
    const who = (...tasks: [number, string, string][]) => settled(found(...tasks)).map((t) => [t.line, t.owner, t.text]);
    expect(who([1, 'Tom Berg', 'See the problem with the payment form'])).toEqual([[1, 'You', 'See the problem with the payment form']]);
    // the words from the line where it was taken are better
    expect(who([1, 'Tom Berg', 'See the problem with the payment form'], [2, 'You', 'Fix the payment form'])).toEqual([[1, 'You', 'Fix the payment form']]);
    // "I can take" is said by the owner, unless they speak to the other one
    expect(who([2, 'Tom Berg', 'Fix the form'], [4, 'Tom Berg', 'Book the room'])).toEqual([[1, 'You', 'Fix the form'], [3, 'Tom Berg', 'Book the room']]);
    // somebody else than the speaker was named, so it stays
    expect(who([1, 'Priya Shah', 'Fix the payment form'])).toEqual([[0, 'Priya Shah', 'Fix the payment form']]);
  });

  it('is no task when it only repeats a sentence, and is judged by what was said', () => {
    const said = [line('Tom Berg', 'Quick round. The migration went live on Tuesday.'), line('Tom Berg', 'Thanks. I will write the report', 1), line('You', 'I fixed the login bug yesterday', 2)];
    const texts = ['The migration went live on Tuesday', 'Write the report', 'Fix the login bug'];
    const { tasks } = kept({ title: '', summary: '', decisions: [], tasks: texts.map((text, i) => ({ line: i + 1, owner: i < 2 ? 'Tom Berg' : 'You', due: '-', text })) }, { ...meeting, lines: said }, [0, 3]);
    expect(tasks.map((t) => t.text)).toEqual(['Write the report', 'Fix the login bug']);
    // the model's own note would talk it into a task
    expect(saidPrompt(said[2])).toContain('You: "I fixed the login bug yesterday"');
    expect(saidPrompt(said[2])).not.toContain('Fix the login bug');
    expect([...labelled('1. past', ['promise', 'need'])]).toEqual([]);
    expect([...labelled('1. need', ['promise', 'need'])]).toEqual([0]);
  });

  it('is one only when somebody asked for the work or took it on', async () => {
    // as a real call was heard: the model took the marked lines for tasks, and its own check let them through
    const call = [
      line('Priya Shah', 'So um should I say allow once on the jira'), line('You', 'Yeah allow it', 1), line('Priya Shah', 'My cheetah um is token is getting expired', 2), line('You', 'You can renew it', 3),
      line('Priya Shah', "We then detail description as I'm with the final draft", 4), line('You', 'You have to press allow and then refresh the page', 5), line('Priya Shah', 'I will just scroll down and share my screen', 6), line('You', "I don't think we have to worry about that", 7),
      line('Priya Shah', 'And I need to um send the invoice to to Brightwater by Friday', 8), line('You', 'Uh the pictures are still the old ones', 9), line('Priya Shah', 'Can you replace those?', 10), line('You', 'Sure, by the end of the month', 11), line('Tom Berg', 'You have to sign the contract by Monday', 12),
    ];
    const t = (at: number, text = `task ${at}`, owner = 'You') => ({ text, line: at, owner, due: null });
    const stays = async (found: Task[], says: string, lines = call) => (await realTasks(found, lines, async () => says)).map((x) => x.line);
    expect(await stays(call.map((_, i) => t(i)), 'promise')).toEqual([8, 10, 11, 12]);
    const others = [line('You', 'Priya will send the slides'), line('You', 'It will rain and they will say no', 1), line('You', 'I will be here all of next week', 2)];
    expect(await stays(others.map((_, i) => t(i)), 'promise', others)).toEqual([0]);
    // what is wrong comes first, and then the work is asked for
    expect(await stays([t(9, 'Replace the pictures')], 'request')).toEqual([9]);
    expect(await stays([t(9, 'Replace the pictures'), t(10, 'Replace the old pictures')], 'request')).toEqual([10]);
    // one task for several people is for the one who has it
    expect((await realTasks([t(8, 'Send the invoice'), t(8, 'Send the invoice', 'Priya Shah'), t(8, 'Send the invoice', 'Tom Berg')], call, async () => 'promise')).map((x) => x.owner)).toEqual(['Priya Shah']);
    // the model still has to agree
    expect(await stays([t(8)], 'past')).toEqual([]);
    // in other languages there is only the model
    expect(await stays([t(0)], 'promise', [line('You', 'Ich schicke morgen den Bericht an die Kollegen in Berlin')])).toEqual([0]);
  });

  it('has words, and is about something that was said', () => {
    const said = [line('Tom Berg', 'My token is getting expired'), line('You', 'I can renew it', 1)];
    const texts = ['-', 'Renew the token', 'Order new laptops'];
    expect(kept({ title: '', summary: '', decisions: [], tasks: texts.map((text) => ({ line: 2, owner: 'You', due: '-', text })) }, { ...meeting, lines: said }, [0, 2]).tasks.map((x) => x.text)).toEqual(['Renew the token']);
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

describe('a discarded task', () => {
  const t = (text: string, line: number, owner: string | null = null) => ({ text, line, owner, due: null });
  const m = { title: 'Release', summary: 'We met.', decisions: [], tasks: [t('Write the release notes', 0, 'Priya Shah'), t('Check the backup logs', 1, 'You'), t('Book the room', 2)] };

  it('leaves the tasks and minutes.md, and comes back to its place', () => {
    const off = moved(m, 1, true);
    expect(off.tasks.map((x) => x.line)).toEqual([0, 2]);
    expect(minutesMarkdown(off, lines)).not.toContain('backup');
    const both = moved(off, 0, true);
    expect(both.discarded!.map((x) => x.line)).toEqual([0, 1]);
    expect(moved(moved(both, 1, false), 0, false)).toEqual({ ...m, discarded: [] });
    expect(minutesMarkdown({ ...m, tasks: [] }, lines)).toContain('No tasks to assign were found in this meeting.');
  });

  it('gets a corrected name too', () => {
    const now = renamed(moved(m, 0, true), { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true });
    expect(now.discarded![0].owner).toBe('Ana Ruiz');
  });

  it('stays away when the summary is written again', () => {
    const again = { ...m, tasks: [t('Write release notes', 0, 'Priya Shah'), t('Check the backup logs', 1, 'You')] };
    expect(stillDiscarded(again, [m.tasks[0]])).toEqual({ ...again, tasks: [again.tasks[1]], discarded: [m.tasks[0]] });
    expect(stillDiscarded(again, [])).toBe(again);
  });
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
    const w = new MinutesWriter({ agents: new Agents({ data: '/none', command: '', changed: () => {} }), root, tier: null, script, waiting: [], myName: () => '', save: (x) => (saved = x), fetch: () => Promise.reject(new Error('no network')), words: String, changed: () => {} });
    return { w, dir, saved: () => saved, step: (d: string) => w.show(d).meeting?.step };
  };
  const good = `process.on('message', (m) => setTimeout(() => process.send({ t: 'done', ms: 1, minutes: { title: 'T' + m.gpu, summary: 'S', tasks: [], decisions: [] } }, () => process.exit()), 150))`;

  it('writes nothing more about a meeting that is deleted, and goes on with the next', async () => {
    const { w, dir, saved, step } = setup(good);
    const talk = [...lines, line('You', 'word '.repeat(30), 4)];
    const [a, b, c] = [dir('a', talk), dir('b', talk), dir('c', talk)];
    w.add(a);
    w.add(b);
    w.add(c);
    expect(step(a)).toBe('writing');
    expect([w.forget(a), w.forget(b)]).toEqual([true, true]);
    expect(saved()).toEqual([c]);
    await vi.waitFor(() => expect(step(c)).toBe('done'), 5000);
    expect([existsSync(join(a, 'minutes.json')), existsSync(join(b, 'minutes.json'))]).toEqual([false, false]);
    expect(step(a)).toBe('none');
    // it could not be deleted after all: its summary comes like before
    w.add(a);
    await vi.waitFor(() => expect(step(a)).toBe('done'), 5000);
    expect(w.forget(a)).toBe(false);
  });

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
    expect(readFileSync(join(a, 'minutes.md'), 'utf8')).toContain('No tasks to assign');
    expect(later.show(a).meeting).toEqual({ step: 'done', minutes: { title: 'Ttrue', summary: 'S', tasks: [], decisions: [] } });
    expect(later.show(dir('c', talk)).meeting).toEqual({ step: 'none' });
  });

  it('writes the summary of an older meeting when it is opened, and only then', async () => {
    const { w, dir, saved, step } = setup(good);
    const talk = [...lines, line('You', 'word '.repeat(30), 4)];
    const [old, done, broken] = [dir('old', talk), dir('done', talk), dir('broken', talk)];
    writeFileSync(join(done, 'minutes.json'), JSON.stringify({ title: 'Mine', summary: 'S', tasks: [], decisions: [] }));
    writeFileSync(join(broken, 'minutes.json'), '{ changed by hand');
    expect(step(old)).toBe('none');
    for (const d of [done, broken, old]) w.want(d);
    expect([step(done), step(broken), saved()]).toEqual(['done', 'none', [old]]);
    await vi.waitFor(() => expect(step(old)).toBe('done'), 5000);
    expect(readFileSync(join(broken, 'minutes.json'), 'utf8')).toBe('{ changed by hand');
    expect(w.show(done).meeting).toMatchObject({ minutes: { title: 'Mine' } });
  });

  it('a meeting that no longer fits in the queue gets its turn when it is opened again', () => {
    const { w, dir, saved, step } = setup(good);
    w.hold('recording');
    const dirs = Array.from({ length: 21 }, (_, i) => dir(`m${i}`));
    for (const d of dirs) w.want(d);
    expect(saved()).not.toContain(dirs[0]);
    expect(step(dirs[0])).toBe('none');
    w.want(dirs[0]);
    expect(saved()[0]).toBe(dirs[0]);
  });

  it('tries again without the graphics card, then says why it failed', async () => {
    const { w, dir, step } = setup(`process.on('message', (m) => process.send({ t: 'error', message: 'gpu ' + m.gpu }, () => process.exit(1)))`);
    const a = dir('a', [line('You', 'word '.repeat(30))]);
    w.add(a);
    await vi.waitFor(() => expect(step(a)).toBe('failed'), 5000);
    expect(w.show(a).meeting).toEqual({ step: 'failed', why: 'gpu false' });
  });

  it('discards a task on the disk, keeps what the owner wrote in minutes.md, and can still take back a corrected name', async () => {
    const task = (text: string, line: number, owner: string | null) => ({ text, line, owner, due: null });
    const minutes = { title: 'T', summary: 'S', decisions: [], tasks: [task('Write the notes', 0, 'Priya Shah'), task('Check the logs', 1, 'You')] };
    const { w, dir, step } = setup(`process.on('message', () => process.send({ t: 'done', ms: 1, minutes: ${JSON.stringify(minutes)} }, () => process.exit()))`);
    const talk = [...lines, line('You', 'word '.repeat(30), 4)];
    const a = dir('a', talk);
    w.add(a);
    await vi.waitFor(() => expect(step(a)).toBe('done'), 5000);
    const saved = () => JSON.parse(readFileSync(join(a, 'minutes.json'), 'utf8'));
    const md = () => readFileSync(join(a, 'minutes.md'), 'utf8');

    const c = { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true };
    const now = [line('Ana Ruiz', talk[0].text), ...talk.slice(1)];
    expect(w.correct(a, c, talk, now)).toBe(true);
    expect(w.move(a, 1, true, now)).toBe(true);
    expect(saved().tasks.map((t: { owner: string }) => t.owner)).toEqual(['Ana Ruiz']);
    expect(md()).not.toContain('Check the logs');
    expect(w.undo(a, c, now, talk)).toBe(true);
    expect(saved()).toEqual({ ...minutes, tasks: [minutes.tasks[0]], discarded: [minutes.tasks[1]] });

    writeFileSync(join(a, 'minutes.md'), `${md()}My own note`);
    expect(w.move(a, 0, true, talk)).toBe(false);
    expect(md()).toContain('My own note');
    expect(saved().tasks).toEqual([]);

    // written again, the model finds both once more
    w.add(a);
    await vi.waitFor(() => expect(step(a)).toBe('done'), 5000);
    expect(saved()).toMatchObject({ tasks: [], discarded: [{ line: 0 }, { line: 1 }] });
    // a file from before, with the words of then for no tasks, was not changed by its owner
    writeFileSync(join(a, 'minutes.md'), md().replace('No tasks to assign were found in this meeting.', 'No tasks came up.'));
    expect(w.move(a, 0, false, talk)).toBe(true);
    expect(md()).toContain('Write the notes');
  });
});

describe('your own notes', () => {
  const note = { ms: 6000, text: 'backups' };

  it('are cleaned, kept in order, changed by their time, and go away without text', () => {
    let notes = withNote([], 6000, '  backups\n ');
    expect(notes).toEqual([note]);
    notes = withNote(notes, 1000, 'notes');
    expect(notes.map((n) => n.text)).toEqual(['notes', 'backups']);
    expect(withNote(notes, 6000, 'logs').map((n) => n.text)).toEqual(['notes', 'logs']);
    expect(withNote(notes, 1000, '  ')).toEqual([note]);
    expect(withNote([], 1, 'x'.repeat(900))[0].text).toHaveLength(300);
  });

  it('come back from the disk, and a damaged file has none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'od-'));
    expect(readNotes(dir)).toEqual([]);
    saveNotes(dir, [note]);
    expect(readNotes(dir)).toEqual([note]);
    writeFileSync(join(dir, 'notes.json'), JSON.stringify([null, { ms: 'x', text: 'a' }, { ms: 5 }, note]));
    expect(readNotes(dir)).toEqual([note]);
    writeFileSync(join(dir, 'notes.json'), '[{');
    expect(readNotes(dir)).toEqual([]);
  });

  it('belong to the line that was being said, each to one part of a long meeting', () => {
    expect([0, 5000, 14_000, 99_000].map((ms) => lineAt(lines, ms))).toEqual([0, 1, 2, 3]);
    expect(lineAt([], 5)).toBe(0);
    const notes = [0, 6000, 11_000, 99_000].map((ms) => ({ ms, text: String(ms) }));
    // lines 1 and 2 are in both parts
    expect(notesOf({ lines, notes }, [[0, 3], [1, 4]]).map((p) => p.map((n) => n.ms))).toEqual([[0, 6000, 11_000], [99_000]]);
  });

  it('are put to the model, which is asked the same as ever when there are none', () => {
    expect(summaryPrompt([])).toBe(SUMMARY_PROMPT);
    expect(summaryPrompt([note])).toContain('- backups');
    expect(pointPrompt(meeting, note)).toContain('right after line 2: "backups"');
  });

  it('get what was said about them, or stand alone', () => {
    const at = (answer: string) => pointOf(note, readPoint(answer), meeting, [0, 4]);
    expect(at('[2] you check the backup logs')).toEqual({ ms: 6000, note: 'backups', text: 'You check the backup logs', line: 1 });
    const alone = { ms: 6000, note: 'backups', text: null, line: 1 };
    // nothing found, a line that isn't there, and something nobody said
    for (const a of ['none', '[9] You check the backup logs', '[2] Everything costs seven hundred euros yearly']) expect(at(a)).toEqual(alone);
    const point = at('[2] You check the backup logs');
    expect([0, 3, 4].map((line) => besideNote({ line }, [point]))).toEqual([true, true, false]);
    expect(besideNote({ line: 1 }, [alone])).toBe(false);
  });

  it('are in minutes.md, keep your words when a name is corrected, and are read again when one comes late', async () => {
    const m = { title: 'T', summary: 'S', tasks: [], decisions: [], points: [{ ms: 6000, note: 'ask Priya Shah', text: 'Priya Shah writes the notes', line: 0 }, { ms: 9000, note: 'lunch', text: null, line: 1 }] };
    expect(minutesMarkdown(m, lines)).toContain('## Your notes\n\n- **ask Priya Shah** (00:06)\n  Priya Shah writes the notes\n  > "I will write the release notes by Friday" Priya Shah, 00:00\n- **lunch** (00:09)');
    expect(renamed(m, { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true }).points![0]).toMatchObject({ note: 'ask Priya Shah', text: 'Ana Ruiz writes the notes' });

    const root = mkdtempSync(join(tmpdir(), 'od-'));
    const model = modelFile(root, modelOf('low'));
    writeFileSync(model, '');
    const script = join(root, 'writer.cjs');
    writeFileSync(script, `process.on('message', (m) => setTimeout(() => process.send({ t: 'done', ms: 1, minutes: { title: m.meeting.notes.map((n) => n.text).join(), summary: 'S', tasks: [], decisions: [] } }, () => process.exit()), 300))`);
    const dir = join(root, 'a');
    mkdirSync(dir);
    writeFileSync(join(dir, 'transcript.json'), JSON.stringify({ lines: [line('You', 'word '.repeat(30))] }));
    const w = new MinutesWriter({ agents: new Agents({ data: '/none', command: '', changed: () => {} }), root, tier: 'low', script, waiting: [], myName: () => '', save: () => {}, fetch: () => Promise.reject(new Error('no network')), words: String, changed: () => {} });
    w.add(dir);
    saveNotes(dir, [note]);
    w.noted(dir);
    await vi.waitFor(() => expect(w.show(dir).meeting).toMatchObject({ step: 'done', minutes: { title: 'backups' } }), 5000);
  });
});

describe('the key highlights', () => {
  const m: Minutes = { title: 'T', summary: 'Priya Shah fixed the login. It ships on May 5. Nobody took the backup.', tasks: [], decisions: [] };
  it('of a summary from before they were written are its sentences', () => {
    expect(highlightsOf(m)).toEqual(['Priya Shah fixed the login.', 'It ships on May 5.', 'Nobody took the backup.'].map((text) => ({ text, line: null })));
    expect(minutesMarkdown(m, lines)).toContain('## Key highlights\n\n- Priya Shah fixed the login.\n- It ships on May 5.\n');
  });
  it('say where they come from, and get a corrected name', () => {
    const now = { ...m, highlights: [{ text: 'Priya Shah writes the notes.', line: 0 }] };
    expect(minutesMarkdown(now, lines)).toContain('- Priya Shah writes the notes. (Priya Shah, 00:00)');
    const other = renamed(now, { from: 'Priya Shah', to: 'Ana Ruiz', lines: [0], all: true });
    expect(other.highlights).toEqual([{ text: 'Ana Ruiz writes the notes.', line: 0 }]);
    expect(namedAsBefore(other, now)).toEqual(now);
  });
  it('are asked for stretch by stretch, so that the end of a meeting is not left out', () => {
    expect([1, 4, 8, 20].map(mostPoints)).toEqual([10, 4, 2, 2]);
    const long = Array.from({ length: 60 }, (_, i) => line('You', 'word '.repeat(20), i));
    for (const [span, of] of [[[0, 60], 1], [[17, 60], 4], [[0, 1], 1], [[5, 9], 20]] as const) {
      const { spans, points } = stretches(long, [...span], of);
      expect(spans[0][0]).toBe(span[0]);
      expect(spans.at(-1)![1]).toBe(span[1]);
      spans.slice(1).forEach(([from], i) => expect(from).toBe(spans[i][1]));
      expect(spans.length * points).toBeGreaterThanOrEqual(mostPoints(of));
    }
    expect(highlightsPrompt([10, 20], 4)).toContain('lines 11 to 20');
  });
});
