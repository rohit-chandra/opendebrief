// Writes the minutes of finished meetings, one at a time and never during a recording. Meetings that wait (for the
// model, for a call to end, for the app to be opened again) are remembered by their folder.

import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import * as path from 'node:path';
import { fits, getModel, hasModel, modelFile, modelOf, MODELS, recommended, type Tier } from '../minutes/model';
import { minutesMarkdown, moved, namedAsBefore, NO_TASKS, NO_TASKS_THEN, peopleOf, renamed, stillDiscarded, styleNotes, styleOf, tooShort, type Correction, type Meeting, type Minutes, type StyleNote } from '../minutes/minutes';
import { guess, isStyle, type Style } from '../minutes/styles';
import type { FromWriter, ToWriter } from '../minutes/writer';
import { isAgent, type Agent } from '../agents/agents';
import type { Fetch } from '../model/install';
import { othersIn, type CallSample } from '../names/attribute';
import type { Line } from '../types';
import { AgentWriter, type Agents, type AgentsState } from './agents';
import { discardedEarlier } from './again';
import { replaceFile } from './folder';
import { readNotes } from './notes';

/** How far the notes for the style just picked are, while the rest of the summary is already here */
export type More = { step: 'waiting' } | { step: 'writing'; part: number; of: number } | { step: 'failed'; why: string };
/** none: nobody has asked for this meeting's summary yet */
export type MinutesState = { step: 'none' } | { step: 'waiting' } | { step: 'writing'; part: number; of: number } | { step: 'short' } | { step: 'failed'; why: string } | { step: 'done'; minutes: Minutes; more?: More };
export interface SummaryState {
  models: { tier: Tier; name: string; about: string; bytes: number; memory: number; ready: boolean; fits: boolean; recommended: boolean }[];
  /** what writes the summaries: a model on this computer, once it is here, or a coding agent */
  using: Tier | Agent | null;
  /** a model is here, which also answers questions */
  local: boolean;
  agents: AgentsState;
  /** part: 0 to 1 */
  download: { tier: Tier; part: number } | null;
  error: string | null;
  /** the meeting in the window */
  meeting: MinutesState | null;
  /** the style it has, or will be written in; null while its text is still being written */
  style: Style | null;
}

/** a writer that says nothing for this long is stuck; reading one part takes a slow computer a few minutes */
const SILENT_MS = 15 * 60_000;
const MOST_WAITING = 20;
/** the names of calls whose style is remembered, the latest ones */
const MOST_CALLS = 200;
const named = (title: string) => title.trim().toLowerCase();
const missesNotes = (s: MinutesState) => s.step === 'done' && !styleNotes(s.minutes);

/** file: a recording is being written down, on a computer without the memory for both */
type Hold = 'recording' | 'question' | 'file';

export class MinutesWriter {
  readonly state: SummaryState;
  /** how many summaries were written since the app was opened */
  written = 0;
  private readonly states = new Map<string, MinutesState>();
  /** the style of meetings that have no summary yet */
  private readonly styles = new Map<string, Style>();
  /** the style that was picked last for a call with this name */
  private calls: [string, Style][];
  private child?: { kill(): unknown };
  /** the model on this computer that is used when it needs one */
  private tier: Tier | null;
  /** the folder of the meeting that the writer is at, and the names corrected since it read the transcript */
  private at?: string;
  private late: Correction[] = [];
  /** each meeting's minutes as they were before its last correction, for taking it back */
  private readonly before = new Map<string, { c: Correction; minutes: Minutes }>();
  /** what the computer is needed for now, more than for this */
  private readonly held = new Set<Hold>();
  /** the writer was ended here, not by a fault */
  private ended = false;
  /** what it answers has a name that was taken back, also if the answer is already here */
  private stale = false;
  /** false once the graphics card let a writer down */
  private gpu = true;

  constructor(
    private readonly o: { root: string; tier: Tier | null; agent?: Agent | null; agents: Agents; script: string; node?: string; waiting: string[]; styles?: [call: string, style: Style][]; myName: () => string; save(waiting: string[], tier: Tier | null, styles: [string, Style][], agent: Agent | null): void; fetch: Fetch; words(e: unknown): string; changed(): void },
  ) {
    this.calls = o.styles ?? [];
    const best = recommended(totalmem());
    const models = MODELS.map((m) => ({ tier: m.tier, name: m.name, about: m.about, bytes: m.bytes, memory: m.memory, ready: hasModel(o.root, m), fits: fits(m, totalmem()), recommended: m.tier === best }));
    this.tier = models.find((m) => m.ready && m.tier === o.tier)?.tier ?? models.find((m) => m.ready)?.tier ?? null;
    this.state = { models, using: o.agent ?? this.tier, local: !!this.tier, agents: o.agents.state, download: null, error: null, meeting: null, style: null };
  }

  /** the state for the window, with the meeting it shows */
  show(dir: string | undefined): SummaryState {
    const s = dir ? this.look(dir) : null;
    this.state.meeting = s;
    this.state.style = s?.step === 'done' ? styleOf(s.minutes) : dir ? (this.styles.get(dir) ?? null) : null;
    return this.state;
  }

  private look(dir: string): MinutesState {
    let s = this.states.get(dir);
    if (!s) {
      s = saved(dir);
      if (this.o.waiting.includes(dir)) s = s.step === 'done' && missesNotes(s) ? { ...s, more: { step: 'waiting' } } : { step: 'waiting' };
      this.states.set(dir, s);
      if (s.step !== 'done') this.usual(dir);
    }
    return s;
  }

  /** The style this meeting starts with: the one picked for a call with the same name before, or what the name says. */
  private usual(dir: string): void {
    if (this.styles.has(dir)) return;
    let title = '';
    try {
      title = titleOf(dir);
    } catch {
      /* it has no transcript, or not one that can be read */
    }
    this.styles.set(dir, new Map(this.calls).get(named(title)) ?? guess(title));
  }

  /** Shows this meeting in another style from now on, and calls with its name too. Only what that style adds is written; the tasks and their tickets stay. */
  pick(dir: string, style: Style): void {
    const s = this.look(dir);
    // its text is still being written
    if (s.step !== 'done' && !this.styles.has(dir)) return;
    if (s.step === 'done' && styleOf(s.minutes) === style && s.more && s.more.step !== 'failed') return;
    let lines: Line[];
    try {
      const title = named(titleOf(dir));
      if (title) this.calls = [...this.calls.filter(([t]) => t !== title), [title, style] as [string, Style]].slice(-MOST_CALLS);
      lines = readForMinutes(dir, '').lines;
    } catch (e) {
      if (s.step === 'done') this.states.set(dir, { ...s, more: { step: 'failed', why: `The transcript could not be read: ${(e as Error).message}` } });
      return this.o.changed();
    }
    this.styles.set(dir, style);
    this.save();
    if (s.step !== 'done') return this.o.changed();
    if (styleOf(s.minutes) !== style) this.put(dir, s.minutes, { ...s.minutes, style }, lines, lines);
    if (dir === this.at) {
      // it is writing the notes of the style before
      this.ended = true;
      this.child?.kill();
    }
    this.complete(dir);
  }

  /** Has the notes written that the style of a finished summary still needs */
  private complete(dir: string): void {
    const s = this.states.get(dir);
    if (s?.step !== 'done') return;
    const waiting = this.o.waiting.filter((d) => d !== dir);
    this.o.waiting = missesNotes(s) ? [dir, ...waiting].slice(0, MOST_WAITING) : waiting;
    this.states.set(dir, { step: 'done', minutes: s.minutes, ...(missesNotes(s) ? { more: { step: 'waiting' } } : {}) });
    this.save();
    this.next();
  }

  /** This meeting's text is still being written. Its summary comes by itself once `add` is called. */
  expect(dir: string): void {
    this.states.set(dir, { step: 'waiting' });
  }

  /** The newest meeting is written first: it is the one being looked at. */
  add(dir: string): void {
    const all = [dir, ...this.o.waiting.filter((d) => d !== dir)];
    this.o.waiting = all.slice(0, MOST_WAITING);
    // these start again when somebody opens them
    for (const d of all.slice(MOST_WAITING)) this.states.delete(d);
    this.save();
    const s = this.states.get(dir);
    if (s?.step === 'done') this.styles.set(dir, styleOf(s.minutes));
    this.usual(dir);
    this.states.set(dir, { step: 'waiting' });
    // other minutes are coming, and what was before a correction says nothing about them
    this.before.delete(dir);
    this.next();
  }

  /** This meeting was opened. If it never got a summary, because there was no model yet or it is from before there were summaries, it gets one now. */
  want(dir: string): void {
    // a file that can't be read may have been changed by hand, so it is left alone
    if (this.look(dir).step === 'none' && !existsSync(path.join(dir, 'minutes.json'))) this.add(dir);
  }

  /** This meeting is being deleted: nothing more is written about it. Says whether it was still waiting for its summary. */
  forget(dir: string): boolean {
    const waited = this.o.waiting.includes(dir);
    this.drop(dir);
    this.o.waiting = this.o.waiting.filter((d) => d !== dir);
    this.states.delete(dir);
    this.before.delete(dir);
    if (waited) this.save();
    return waited;
  }
  /** Its transcript is another one now, and what is being written comes from the old one. */
  restart(dir: string): void {
    this.drop(dir);
    this.add(dir);
  }
  /** Its files were put back as they were, with the summary they had. */
  reread(dir: string): void {
    this.drop(dir);
    this.o.waiting = this.o.waiting.filter((d) => d !== dir);
    this.save();
    this.states.set(dir, saved(dir));
    this.before.delete(dir);
    // it may have been put aside before the notes of its style were there
    this.complete(dir);
    this.o.changed();
  }
  private drop(dir: string): void {
    if (dir !== this.at) return;
    this.ended = this.stale = true;
    this.child?.kill();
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
    }
    if (s?.step !== 'done') return true;
    const before = this.before.get(dir);
    if (before?.c === c) {
      const same = this.put(dir, s.minutes, namedAsBefore(s.minutes, before.minutes), was, now);
      if (dir !== this.at) this.complete(dir);
      return same;
    }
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
    this.drop(dir);
  }

  private put(dir: string, old: Minutes, minutes: Minutes, was: readonly Line[], now: readonly Line[]): boolean {
    replaceFile(path.join(dir, 'minutes.json'), JSON.stringify(minutes, null, 2));
    const s = this.states.get(dir);
    this.states.set(dir, { step: 'done', minutes, ...(s?.step === 'done' && s.more ? { more: s.more } : {}) });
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
  hold(by: Hold): void {
    this.held.add(by);
    // an agent's model is somewhere else, so it goes on
    if (!(this.child instanceof AgentWriter)) this.stop();
  }
  private stop(): void {
    this.ended = !!this.child;
    this.child?.kill();
  }
  release(by: Hold): void {
    this.held.delete(by);
    this.next();
  }
  close(): void {
    this.hold('recording');
    this.stop();
  }

  /** Uses this agent or model from now on, and downloads a model first if it isn't here. The other models stay. ask: only for questions */
  async choose(what: Tier | Agent, ask = false): Promise<void> {
    if (isAgent(what)) {
      this.state.using = what;
      this.state.error = null;
      this.save();
      return this.next();
    }
    const tier = what;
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
      this.tier = tier;
      if (!ask) this.state.using = tier;
      this.state.local = true;
      this.save();
    }
    this.next();
  }

  /** some meeting still waits for its summary, and could get it */
  get waiting(): boolean {
    return !!this.state.using && this.o.waiting.length > 0;
  }
  /** the file of the model on this computer, once it is here. It answers questions, also when an agent writes the summaries */
  get file(): string | null {
    return this.tier && modelFile(this.o.root, modelOf(this.tier));
  }

  private save(): void {
    this.o.save(this.o.waiting, this.tier, this.calls, isAgent(this.state.using) ? this.state.using : null);
  }

  next(): void {
    this.o.changed();
    const { using } = this.state;
    if ((isAgent(using) ? this.held.has('recording') : this.held.size) || this.child || !using) return;
    const dir = this.o.waiting[0];
    if (!dir) return;
    const s = this.look(dir);
    // the rest of its summary is there
    const base = s.step === 'done' && missesNotes(s) ? s.minutes : null;
    let meeting: Meeting;
    try {
      meeting = readForMinutes(dir, this.o.myName());
    } catch (e) {
      // deleted or moved by its owner, or unreadable
      return this.failed(dir, `The transcript could not be read: ${(e as Error).message}`);
    }
    if (!base && tooShort(meeting.lines)) return this.finish(dir, { step: 'short' });
    this.usual(dir);
    this.write(dir, meeting, base ? styleOf(base) : this.styles.get(dir)!, !!base);
  }

  /** only: a finished summary gets the notes of its style, and keeps the rest */
  private write(dir: string, meeting: Meeting, style: Style, only: boolean): void {
    const log = (s: string) => {
      try {
        appendFileSync(path.join(dir, 'log.txt'), `${new Date().toISOString()} minutes: ${s}\n`);
      } catch {
        /* never worth failing for */
      }
    };
    const { using } = this.state;
    const model = isAgent(using) ? null : fork(this.o.script, [], { ...(this.o.node ? { execPath: this.o.node } : {}), stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    const child = model ?? new AgentWriter(this.o.agents, using as Agent, meeting, style, only);
    const gpu = this.gpu && !!model;
    this.child = child;
    this.at = dir;
    this.late = [];
    this.ended = this.stale = false;
    const at = (part: number, of: number) => {
      const s = this.states.get(dir);
      this.states.set(dir, only && s?.step === 'done' ? { ...s, more: { step: 'writing', part, of } } : { step: 'writing', part, of });
    };
    at(1, 1);
    let done: Minutes | undefined;
    let notes: StyleNote[][] | undefined;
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
    model?.stderr!.on('data', (d) => (said = (said + String(d)).slice(-2000)));
    model?.on('error', (e) => (why = e.message));
    const hear = (m: FromWriter) => {
      listen();
      if (m.t === 'loaded') log(`${this.state.using} model loaded in ${m.ms} ms, graphics: ${m.gpu}, layers on it: ${m.layers}`);
      else if (m.t === 'part') {
        at(m.part, m.of);
        this.o.changed();
      } else if (m.t === 'error') why = m.message;
      else if (m.t === 'done') {
        done = m.minutes;
        log(`written in ${m.ms} ms, style: ${style}, by: ${using}`);
      } else if (m.t === 'notes') {
        notes = m.notes;
        log(`notes for the style ${style} written in ${m.ms} ms`);
      }
    };
    const close = (code: number | null) => {
      clearTimeout(silent);
      this.child = undefined;
      this.at = undefined;
      const now = this.states.get(dir);
      // another style was picked at the last moment: that one is written next
      if (notes && !this.stale && now?.step === 'done' && styleOf(now.minutes) === style) {
        // names corrected meanwhile are in the summary already, but not in these
        const fresh = this.late.reduce<Minutes>((m, c) => renamed(m, c), { title: '', summary: '', tasks: [], decisions: [], notes: { [style]: notes } });
        try {
          const { lines } = readForMinutes(dir, '');
          this.put(dir, now.minutes, { ...now.minutes, notes: { ...now.minutes.notes, ...fresh.notes } }, lines, lines);
        } catch (e) {
          return this.failed(dir, `They could not be saved: ${(e as Error).message}`);
        }
        return this.complete(dir);
      }
      if (done && !this.stale) {
        try {
          // before the names: the discarded tasks have those that were corrected already, and the line decides
          done = stillDiscarded(done, savedMinutes(dir)?.discarded ?? discardedEarlier(dir));
          for (const c of this.late) {
            this.before.set(dir, { c, minutes: done });
            done = renamed(done, c);
          }
          replaceFile(path.join(dir, 'minutes.json'), JSON.stringify(done, null, 2));
          replaceFile(path.join(dir, 'minutes.md'), minutesMarkdown(done, this.late.length ? readForMinutes(dir, '').lines : meeting.lines));
        } catch (e) {
          return this.finish(dir, { step: 'failed', why: `The summary could not be saved: ${(e as Error).message}` });
        }
        this.written++;
        const picked = this.styles.get(dir);
        this.finish(dir, { step: 'done', minutes: done });
        if (picked && picked !== styleOf(done)) this.pick(dir, picked);
        return;
      }
      if (this.ended || notes) {
        this.ended = false;
        if (now?.step === 'done') return this.complete(dir);
        this.states.set(dir, this.o.waiting.includes(dir) ? { step: 'waiting' } : saved(dir));
        return this.next();
      }
      why ||= `It stopped (code ${code}).`;
      log(`failed: ${why}${said ? `\n${said}` : ''}`);
      if (gpu) {
        // graphics drivers are the usual reason; the processor alone is slower but always works
        this.gpu = false;
        return this.next();
      }
      this.failed(dir, why);
    };
    if (child instanceof AgentWriter) child.on('message', hear).on('close', close);
    else child.on('message', hear).on('close', close);
    model?.send({ model: this.file!, gpu, threads: Math.max(2, Math.floor(cpus().length / 2)), meeting, style, only } satisfies ToWriter);
    this.o.changed();
  }

  private failed(dir: string, why: string): void {
    const s = this.states.get(dir);
    this.finish(dir, s?.step === 'done' ? { ...s, more: { step: 'failed', why } } : { step: 'failed', why });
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
    if (typeof m.title === 'string' && (m.style === undefined || isStyle(m.style)) && typeof m.summary === 'string' && (m.highlights === undefined || Array.isArray(m.highlights)) && Array.isArray(m.tasks) && Array.isArray(m.decisions)) return m as Minutes;
  } catch {
    /* there is none, or it can't be read */
  }
  return null;
}

function titleOf(dir: string): string {
  const { callTitle } = JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8')) as { callTitle?: unknown };
  return typeof callTitle === 'string' ? callTitle : '';
}
/** the transcript, and who was in the call */
export function readForMinutes(dir: string, myName: string): Meeting {
  const { lines } = JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8')) as { lines: Line[] };
  let samples: CallSample[] = [];
  try {
    samples = JSON.parse(readFileSync(path.join(dir, 'call-window.json'), 'utf8')) as CallSample[];
  } catch {
    /* only the people who spoke are known then */
  }
  return { lines, people: peopleOf(lines, othersIn(samples, { myNames: myName ? [myName] : [] })), me: myName || (samples.findLast((s) => s.me)?.me ?? null), notes: readNotes(dir) };
}
