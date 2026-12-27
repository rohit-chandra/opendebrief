// Writes the minutes of finished meetings, one at a time and never during a recording. Meetings that wait (for the
// model, for a call to end, for the app to be opened again) are remembered by their folder.

import { fork, type ChildProcess } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import * as path from 'node:path';
import { fits, getModel, hasModel, modelFile, modelOf, MODELS, recommended, type Tier } from '../minutes/model';
import { minutesMarkdown, moved, namedAsBefore, NO_TASKS, NO_TASKS_THEN, peopleOf, renamed, stillDiscarded, tooShort, type Correction, type Meeting, type Minutes } from '../minutes/minutes';
import type { FromWriter, ToWriter } from '../minutes/writer';
import type { Fetch } from '../model/install';
import { othersIn, type CallSample } from '../names/attribute';
import type { Line } from '../types';
import { replaceFile } from './folder';
import { readNotes } from './notes';

/** none: nobody has asked for this meeting's summary yet */
export type MinutesState = { step: 'none' } | { step: 'waiting' } | { step: 'writing'; part: number; of: number } | { step: 'short' } | { step: 'failed'; why: string } | { step: 'done'; minutes: Minutes };
export interface SummaryState {
  models: { tier: Tier; name: string; about: string; bytes: number; memory: number; ready: boolean; fits: boolean; recommended: boolean }[];
  /** the model that writes, once it is here */
  using: Tier | null;
  /** part: 0 to 1 */
  download: { tier: Tier; part: number } | null;
  error: string | null;
  /** the meeting in the window */
  meeting: MinutesState | null;
}

/** a writer that says nothing for this long is stuck; reading one part takes a slow computer a few minutes */
const SILENT_MS = 15 * 60_000;
const MOST_WAITING = 20;

export class MinutesWriter {
  readonly state: SummaryState;
  private readonly states = new Map<string, MinutesState>();
  private child?: ChildProcess;
  /** the folder of the meeting that the writer is at, and the names corrected since it read the transcript */
  private at?: string;
  private late: Correction[] = [];
  /** each meeting's minutes as they were before its last correction, for taking it back */
  private readonly before = new Map<string, { c: Correction; minutes: Minutes }>();
  /** what the computer is needed for now, more than for this */
  private readonly held = new Set<'recording' | 'question'>();
  /** the writer was ended here, not by a fault */
  private ended = false;
  /** what it answers has a name that was taken back, also if the answer is already here */
  private stale = false;
  /** false once the graphics card let a writer down */
  private gpu = true;

  constructor(
    private readonly o: { root: string; tier: Tier | null; script: string; node?: string; waiting: string[]; myName: () => string; save(waiting: string[], tier: Tier | null): void; fetch: Fetch; words(e: unknown): string; changed(): void },
  ) {
    const best = recommended(totalmem());
    const models = MODELS.map((m) => ({ tier: m.tier, name: m.name, about: m.about, bytes: m.bytes, memory: m.memory, ready: hasModel(o.root, m), fits: fits(m, totalmem()), recommended: m.tier === best }));
    this.state = { models, using: models.find((m) => m.ready && m.tier === o.tier)?.tier ?? models.find((m) => m.ready)?.tier ?? null, download: null, error: null, meeting: null };
  }

  /** the state for the window, with the meeting it shows */
  show(dir: string | undefined): SummaryState {
    if (dir && !this.states.has(dir)) this.states.set(dir, this.o.waiting.includes(dir) ? { step: 'waiting' } : saved(dir));
    this.state.meeting = (dir && this.states.get(dir)) || null;
    return this.state;
  }

  /** This meeting's text is still being written. Its summary comes by itself once `add` is called. */
  expect(dir: string): void {
    this.states.set(dir, { step: 'waiting' });
  }

  /** The newest meeting is written first: it is the one being looked at. */
  add(dir: string): void {
    this.o.waiting = [dir, ...this.o.waiting.filter((d) => d !== dir)].slice(0, MOST_WAITING);
    this.save();
    this.states.set(dir, { step: 'waiting' });
    // other minutes are coming, and what was before a correction says nothing about them
    this.before.delete(dir);
    this.next();
  }

  /** Takes a corrected name over into the minutes. was, now: the transcript before and after. False if minutes.md keeps the old name, because its owner has changed that file. */
  correct(dir: string, c: Correction, was: readonly Line[], now: readonly Line[]): boolean {
    const s = this.states.get(dir);
    // the writer has the old name, and gets the new one when it is done
    if (dir === this.at) this.late.push(c);
    if (s?.step !== 'done') return true;
    this.before.set(dir, { c, minutes: s.minutes });
    return this.put(dir, s.minutes, renamed(s.minutes, c), was, now);
  }

  undo(dir: string, c: Correction, was: readonly Line[], now: readonly Line[]): boolean {
    const s = this.states.get(dir);
    if (dir === this.at) {
      if (this.late.includes(c)) this.late = this.late.filter((x) => x !== c);
      else {
        // it is being written with the name that is now taken back
        this.ended = this.stale = true;
        this.child?.kill();
      }
      return true;
    }
    if (s?.step !== 'done') return true;
    const before = this.before.get(dir);
    if (before?.c === c) return this.put(dir, s.minutes, namedAsBefore(s.minutes, before.minutes), was, now);
    this.add(dir);
    return true;
  }

  /** Takes a task off the list (off), or puts a discarded one back. False if minutes.md stays as it is, because its owner has changed that file. */
  move(dir: string, at: number, off: boolean, lines: readonly Line[]): boolean {
    const s = this.states.get(dir);
    if (s?.step !== 'done') return true;
    // so that the last correction can still be taken back
    const before = this.before.get(dir);
    const done = this.put(dir, s.minutes, moved(s.minutes, at, off), lines, lines);
    if (before) before.minutes = moved(before.minutes, at, off);
    return done;
  }

  /** A note was written or changed. If the writer has already read this meeting, it reads it again. */
  noted(dir: string): void {
    if (dir !== this.at) return;
    this.ended = this.stale = true;
    this.child?.kill();
  }

  private put(dir: string, old: Minutes, minutes: Minutes, was: readonly Line[], now: readonly Line[]): boolean {
    replaceFile(path.join(dir, 'minutes.json'), JSON.stringify(minutes, null, 2));
    this.states.set(dir, { step: 'done', minutes });
    const md = path.join(dir, 'minutes.md');
    let text: string;
    try {
      text = readFileSync(md, 'utf8');
    } catch {
      return true;
    }
    // ticked boxes and notes are worth more than the names
    if (text.replace(NO_TASKS_THEN, NO_TASKS) !== minutesMarkdown(old, was)) return false;
    replaceFile(md, minutesMarkdown(minutes, now));
    return true;
  }

  /** A recording needs the computer for itself, and so does a question: what was being written starts over afterwards. */
  hold(by: 'recording' | 'question'): void {
    this.held.add(by);
    this.ended = !!this.child;
    this.child?.kill();
  }
  release(by: 'recording' | 'question'): void {
    this.held.delete(by);
    this.next();
  }
  close(): void {
    this.hold('recording');
  }

  /** Uses this model from now on, and downloads it first if it isn't here. The other models stay. */
  async choose(tier: Tier): Promise<void> {
    if (this.state.download) return;
    const m = this.state.models.find((x) => x.tier === tier)!;
    this.state.error = null;
    if (!m.ready) {
      this.state.download = { tier, part: 0 };
      this.o.changed();
      try {
        await getModel(this.o.root, modelOf(tier), this.o.fetch, (part) => {
          this.state.download = { tier, part };
          this.o.changed();
        });
        m.ready = true;
      } catch (e) {
        this.state.error = this.o.words(e);
      }
      this.state.download = null;
    }
    if (m.ready) {
      this.state.using = tier;
      this.save();
    }
    this.next();
  }

  /** some meeting still waits for its summary, and could get it */
  get waiting(): boolean {
    return !!this.state.using && this.o.waiting.length > 0;
  }
  /** the file of the model in use, once it is here */
  get file(): string | null {
    return this.state.using && modelFile(this.o.root, modelOf(this.state.using));
  }

  private save(): void {
    this.o.save(this.o.waiting, this.state.using);
  }

  next(): void {
    this.o.changed();
    if (this.held.size || this.child || !this.state.using) return;
    const dir = this.o.waiting[0];
    if (!dir) return;
    let meeting: Meeting;
    try {
      meeting = read(dir, this.o.myName());
    } catch (e) {
      // deleted or moved by its owner, or unreadable
      return this.finish(dir, { step: 'failed', why: `The transcript could not be read: ${(e as Error).message}` });
    }
    if (tooShort(meeting.lines)) return this.finish(dir, { step: 'short' });
    this.write(dir, meeting);
  }

  private write(dir: string, meeting: Meeting): void {
    const log = (s: string) => {
      try {
        appendFileSync(path.join(dir, 'log.txt'), `${new Date().toISOString()} minutes: ${s}\n`);
      } catch {
        /* never worth failing for */
      }
    };
    const gpu = this.gpu;
    const child = fork(this.o.script, [], { ...(this.o.node ? { execPath: this.o.node } : {}), stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    this.child = child;
    this.at = dir;
    this.late = [];
    this.ended = this.stale = false;
    this.states.set(dir, { step: 'writing', part: 1, of: 1 });
    let done: Minutes | undefined;
    let why = '';
    let said = '';
    let silent: NodeJS.Timeout | undefined;
    const listen = () => {
      clearTimeout(silent);
      silent = setTimeout(() => {
        why = 'It took too long.';
        child.kill();
      }, SILENT_MS);
    };
    listen();
    child.stderr!.on('data', (d) => (said = (said + String(d)).slice(-2000)));
    child.on('error', (e) => (why = e.message));
    child.on('message', (m: FromWriter) => {
      listen();
      if (m.t === 'loaded') log(`${this.state.using} model loaded in ${m.ms} ms, graphics: ${m.gpu}, layers on it: ${m.layers}`);
      else if (m.t === 'part') {
        this.states.set(dir, { step: 'writing', part: m.part, of: m.of });
        this.o.changed();
      } else if (m.t === 'error') why = m.message;
      else if (m.t === 'done') {
        done = m.minutes;
        log(`written in ${m.ms} ms`);
      }
    });
    child.on('close', (code) => {
      clearTimeout(silent);
      this.child = undefined;
      this.at = undefined;
      if (done && !this.stale) {
        try {
          // before the names: the discarded tasks have those that were corrected already, and the line decides
          done = stillDiscarded(done, savedMinutes(dir)?.discarded ?? []);
          for (const c of this.late) {
            this.before.set(dir, { c, minutes: done });
            done = renamed(done, c);
          }
          replaceFile(path.join(dir, 'minutes.json'), JSON.stringify(done, null, 2));
          replaceFile(path.join(dir, 'minutes.md'), minutesMarkdown(done, this.late.length ? read(dir, '').lines : meeting.lines));
        } catch (e) {
          return this.finish(dir, { step: 'failed', why: `The summary could not be saved: ${(e as Error).message}` });
        }
        return this.finish(dir, { step: 'done', minutes: done });
      }
      if (this.ended) {
        this.ended = false;
        this.states.set(dir, { step: 'waiting' });
        return this.next();
      }
      why ||= `It stopped (code ${code}).`;
      log(`failed: ${why}${said ? `\n${said}` : ''}`);
      if (gpu) {
        // graphics drivers are the usual reason; the processor alone is slower but always works
        this.gpu = false;
        return this.next();
      }
      this.finish(dir, { step: 'failed', why });
    });
    child.send({ model: modelFile(this.o.root, modelOf(this.state.using!)), gpu, threads: Math.max(2, Math.floor(cpus().length / 2)), meeting } satisfies ToWriter);
    this.o.changed();
  }

  private finish(dir: string, state: MinutesState): void {
    this.states.set(dir, state);
    this.o.waiting = this.o.waiting.filter((d) => d !== dir);
    this.save();
    this.next();
  }
}

/** what an earlier run of the app wrote */
function saved(dir: string): MinutesState {
  const minutes = savedMinutes(dir);
  return minutes ? { step: 'done', minutes } : { step: 'none' };
}
export function savedMinutes(dir: string): Minutes | null {
  try {
    const m = JSON.parse(readFileSync(path.join(dir, 'minutes.json'), 'utf8')) as Partial<Minutes>;
    if (typeof m.title === 'string' && typeof m.summary === 'string' && Array.isArray(m.tasks) && Array.isArray(m.decisions)) return m as Minutes;
  } catch {
    /* there is none, or it can't be read */
  }
  return null;
}

function read(dir: string, myName: string): Meeting {
  const { lines } = JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8')) as { lines: Line[] };
  let samples: CallSample[] = [];
  try {
    samples = JSON.parse(readFileSync(path.join(dir, 'call-window.json'), 'utf8')) as CallSample[];
  } catch {
    /* only the people who spoke are known then */
  }
  return { lines, people: peopleOf(lines, othersIn(samples, { myNames: myName ? [myName] : [] })), me: myName || (samples.findLast((s) => s.me)?.me ?? null), notes: readNotes(dir) };
}
