// Turns sound that is already there into text: the recording of a meeting once more, or a file from anywhere. One at a time, in the
// background, and only while no call is recorded. Nothing in a meeting's folder changes until the new text is complete.

import { execFile } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, promises as fs, readdirSync, readFileSync, rmSync } from 'node:fs';
import * as path from 'node:path';
import type { Language } from '../languages';
import type { SpeechModel } from '../model/speech';
import type { CallSample } from '../names/attribute';
import type { Line } from '../types';
import { bringBack, hasEarlier, putTranscript } from './again';
import type { Engine, VoicesProcess } from './engineProcess';
import { NoSound, writeDown } from './fileJob';
import { dateIn, isSound, KINDS, titleOf } from './fileName';
import { meetingFolder } from './folder';
import { readSound, type Reading } from './reader';
import { stamp } from './session';
import { soundFile } from './sound';

/** the bars in the picture of a recording */
const BARS = 56;

/** what the window asks before it begins */
export interface Asking {
  /** again: a meeting that has its sound. file: a recording from somewhere else */
  kind: 'again' | 'file';
  /** counts up, so that the window knows a new question */
  id: number;
  name: string;
  title: string;
  startedAt: number;
  /** null while the file is being looked at */
  seconds: number | null;
  /** how loud it is, from beginning to end, 0 to 1 */
  wave: number[];
  /** there is an earlier text that can be brought back */
  earlier: boolean;
  /** a meeting whose recording broke off before anything was written down */
  first: boolean;
}
export interface RecordingsState {
  asking: Asking | null;
  /** models: a model is still being downloaded. part: 0 to 1 */
  job: { title: string; kind: Asking['kind']; first: boolean; step: 'models' | 'writing' | 'paused' | 'saving'; part: number; leftMs: number | null; wave: number[]; words: string } | null;
  /** how many wait for that one */
  waiting: number;
  /** the last one that is ready, until it was opened or put away. was: how many lines the text before had */
  ready: { dir: string; title: string; kind: Asking['kind']; lines: number; was: number; /** the text before can be brought back */ earlier: boolean; wave: number[] } | null;
  error: string | null;
}

interface Item extends Asking {
  /** the meeting's folder, or null for a file */
  dir: string | null;
  file: string | null;
  language: Language;
}

interface Options {
  /** a place for unfinished files, emptied at the start */
  temp: string;
  places(): string[];
  recorder: string;
  myName(): string;
  model(l: Language): SpeechModel;
  /** downloads what this language needs; part: 0 to 1 */
  getModels(l: Language, part: (p: number) => void, signal: AbortSignal): Promise<void>;
  load(m: SpeechModel): { engine: Engine; voices: VoicesProcess | null };
  /** whether the computer has time for this now */
  free(): boolean;
  /** began and over: with little memory, the summaries have to wait meanwhile */
  busy(on: boolean): void;
  /** nothing else changes the files of this meeting now */
  settled(dir: string): boolean;
  /** this meeting is new, or has another text. again: the files were put back, with their summary */
  written(dir: string, how: 'new' | 'again' | 'back'): void;
  words(e: unknown): string;
  changed(): void;
}

export class Recordings {
  readonly state: RecordingsState = { asking: null, job: null, waiting: 0, ready: null, error: null };
  private readonly asks: Item[] = [];
  private readonly queue: Item[] = [];
  private current?: { stop(): void };
  private looking?: { item: Item; reading: Reading };
  private ids = 0;

  constructor(private readonly o: Options) {
    rmSync(o.temp, { recursive: true, force: true });
  }

  get busy(): boolean {
    return !!this.state.job;
  }

  /** The recording of this meeting once more */
  again(m: { dir: string; title: string; startedAt: number }): void {
    if (this.asks.length || [this.now, ...this.queue].some((i) => i?.dir === m.dir)) return;
    this.ask({ ...m, kind: 'again', name: '', file: null, earlier: hasEarlier(m.dir), first: !existsSync(path.join(m.dir, 'transcript.json')) });
  }

  async bring(file: string): Promise<void> {
    this.state.error = null;
    const name = path.basename(file);
    const stat = await fs.stat(file).catch(() => null);
    if (!stat?.isFile() || !isSound(name)) {
      this.state.error = `OpenDebrief can't read ${name}. It takes sound and video files: ${KINDS}.`;
      return this.o.changed();
    }
    this.ask({ kind: 'file', dir: null, file, name, title: titleOf(name), startedAt: dateIn(name) ?? stat.mtimeMs, earlier: false, first: false });
  }

  private ask(i: Omit<Item, 'id' | 'seconds' | 'wave' | 'language'>): void {
    this.asks.push({ ...i, id: ++this.ids, seconds: null, wave: [], language: 'auto' });
    if (this.asks.length === 1) this.look();
    this.o.changed();
  }

  /** Finds out how long the next one is and what it looks like, while its question is on the screen. */
  private look(): void {
    this.looking?.reading.stop();
    this.looking = undefined;
    const item = this.asks[0];
    this.state.asking = item ? shown(item) : null;
    if (!item) return;
    const update = () => {
      if (this.asks[0] === item) this.state.asking = shown(item);
      this.o.changed();
    };
    const files = item.dir ? tracksOf(item.dir) : [item.file!];
    const reading = readSound(files, {
      bars: BARS,
      opened: (which, seconds) => {
        if (!which.length) return;
        item.seconds = seconds;
        // the file was closed when the recording ended
        if (item.file && dateIn(item.name) === null) item.startedAt -= seconds * 1000;
        update();
      },
      picture: (loud) => {
        const most = Math.max(...loud, 1e-6);
        item.wave = loud.map((x) => Math.sqrt(x / most));
        if (this.now === item && this.state.job) this.state.job.wave = item.wave;
        update();
      },
    });
    this.looking = { item, reading };
    const drop = (why: string) => {
      this.state.error = why;
      if (this.asks[0] === item) this.forget();
      this.o.changed();
    };
    reading.done.then(
      () => item.seconds === null && drop(noSound(item)),
      // without its picture it can still be written down
      () => this.looking?.item === item && item.seconds === null && drop(noSound(item)),
    );
  }

  /** The user's answer to the question on the screen */
  begin(id: number, a: { title: string; startedAt: number; language: Language }): void {
    const item = this.asks[0];
    if (item?.id !== id || item.seconds === null) return;
    this.asks.shift();
    if (item.kind === 'file') {
      item.title = a.title || item.title;
      item.startedAt = a.startedAt;
    }
    item.language = a.language;
    this.queue.push(item);
    this.state.error = null;
    // its picture may still be coming
    if (this.asks.length) this.look();
    else this.state.asking = null;
    void this.next();
  }

  /** The question is closed without an answer */
  forget(): void {
    this.asks.shift();
    this.look();
    this.o.changed();
  }

  /** The text before comes back, and this one is kept in its place. */
  back(dir: string): void {
    if (this.asks[0]?.dir === dir) this.forget();
    if (this.state.ready?.dir === dir) this.state.ready = null;
    if (this.now?.dir === dir || !this.o.settled(dir)) return;
    try {
      bringBack(dir);
      this.o.written(dir, 'back');
    } catch (e) {
      this.state.error = `The earlier text could not be brought back: ${(e as Error).message}`;
    }
    this.o.changed();
  }

  /** This meeting is being deleted: nothing more is written about it. Resolves once none of its files is open here. */
  async letGo(dir: string): Promise<void> {
    // its picture can still be coming after its question was answered
    const reading = this.looking?.item.dir === dir ? this.looking.reading : null;
    reading?.stop();
    if (this.asks[0]?.dir === dir) this.forget();
    for (const list of [this.asks, this.queue]) list.splice(0, list.length, ...list.filter((i) => i.dir !== dir));
    this.state.waiting = this.queue.length;
    if (this.state.ready?.dir === dir) this.state.ready = null;
    this.o.changed();
    if (this.now?.dir === dir) this.cancel();
    await Promise.all([reading?.done.catch(() => {}), this.now?.dir === dir ? this.working : null]);
  }

  /** Stops the one that is being written. What was there before is as it was. */
  cancel(): void {
    this.current?.stop();
  }
  putAway(): void {
    this.state.ready = null;
    this.state.error = null;
    this.o.changed();
  }

  /** the app is closing */
  close(): void {
    this.queue.length = this.asks.length = 0;
    this.looking?.reading.stop();
    this.cancel();
  }

  private now?: Item;
  /** resolves when `now` is over */
  private working?: Promise<void>;
  private async next(): Promise<void> {
    this.state.waiting = this.queue.length;
    this.o.changed();
    if (this.now) return;
    const item = (this.now = this.queue.shift());
    if (!item) return;
    this.state.waiting = this.queue.length;
    this.state.ready = null;
    this.state.job = { title: item.title, kind: item.kind, first: item.first, step: 'writing', part: 0, leftMs: null, wave: item.wave, words: '' };
    this.o.busy(true);
    this.o.changed();
    try {
      const work = this.work(item, this.state.job);
      this.working = work.catch(() => {});
      await work;
    } catch (e) {
      if ((e as Error).message !== 'stopped') this.state.error = e instanceof NoSound ? noSound(item) : `“${item.title}” could not be written down. ${this.o.words(e)}`;
    }
    this.now = undefined;
    this.current = undefined;
    this.state.job = null;
    this.o.busy(false);
    void this.next();
  }

  private async work(item: Item, job: NonNullable<RecordingsState['job']>): Promise<void> {
    let stopped = false;
    const download = new AbortController();
    const stopHere = () => {
      if (stopped) throw new Error('stopped');
    };
    this.current = {
      stop: () => {
        stopped = true;
        download.abort();
      },
    };
    job.step = 'models';
    const got = this.o.getModels(item.language, (part) => {
      job.part = part;
      this.o.changed();
    }, download.signal);
    await got.catch((e: unknown) => {
      stopHere();
      throw e;
    });
    stopHere();
    const temp = path.join(this.o.temp, String(item.id));
    const notes: string[] = [];
    const model = this.o.model(item.language);
    try {
      mkdirSync(temp, { recursive: true });
      if (item.dir) await joinParts(this.o.recorder, item.dir);
      const files = item.dir ? { them: soundFile(item.dir, 'them') ?? undefined, me: soundFile(item.dir, 'me') ?? undefined } : { them: item.file! };
      const keep = item.dir ? undefined : path.join(temp, 'them.ogg');
      const { engine, voices } = this.o.load(model);
      const t0 = Date.now();
      let result: { lines: Line[]; seconds: number };
      try {
        const writing = writeDown({
          files,
          keep,
          engine,
          voices,
          language: item.language,
          myNames: this.o.myName() ? [this.o.myName()] : [],
          samples: item.dir ? callWindow(item.dir) : [],
          free: () => this.o.free(),
          progress: (p) => {
            Object.assign(job, { step: p.paused ? 'paused' : 'writing', part: p.part, leftMs: p.leftMs, words: p.words });
            this.o.changed();
          },
          log: (s) => notes.push(s),
        });
        this.current = writing;
        result = await writing.done;
      } finally {
        engine.close();
        voices?.close();
      }
      job.step = 'saving';
      this.current = { stop: () => (stopped = true) };
      this.o.changed();
      while (item.dir && !this.o.settled(item.dir)) {
        await new Promise((r) => setTimeout(r, 200));
        stopHere();
      }
      const dir = item.dir ?? newFolder(this.o.places(), item.startedAt);
      const was = item.dir ? countLines(dir) : 0;
      let lines: Line[];
      try {
        if (keep) copyFileSync(keep, path.join(dir, 'them.ogg'));
        lines = putTranscript(dir, result.lines, item.kind === 'file' ? `${item.title} (${stamp(new Date(item.startedAt))})` : `Meeting ${stamp(new Date(item.startedAt))}`, item.startedAt, item.kind === 'file' ? item.title : null);
      } catch (e) {
        // a new folder with half of it helps nobody
        if (!item.dir) rmSync(dir, { recursive: true, force: true });
        throw e;
      }
      notes.push(`${item.kind === 'file' ? 'written down from a file' : 'the transcript was written again'}: ${lines.length} lines (${was} before), ${Math.round(result.seconds)} s of sound in ${Math.round((Date.now() - t0) / 1000)} s, spoken language: ${item.language}, speech model: ${model.name}`);
      log(dir, notes);
      this.state.ready = { dir, title: item.title, kind: item.kind, lines: lines.length, was, earlier: !!item.dir && !item.first, wave: item.wave };
      this.o.written(dir, item.dir ? 'again' : 'new');
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
}

const shown = ({ dir: _, file: __, language: ___, ...rest }: Item): Asking => rest;
const noSound = (i: Item) => (i.dir ? `The sound of “${i.title}” can't be read. Its files may have been moved.` : `There is no sound in ${i.name} that OpenDebrief can read. It takes ${KINDS}.`);
export const tracksOf = (dir: string): string[] => (['them', 'me'] as const).map((t) => soundFile(dir, t)).filter((f): f is string => !!f);

function callWindow(dir: string): CallSample[] {
  try {
    return JSON.parse(readFileSync(path.join(dir, 'call-window.json'), 'utf8')) as CallSample[];
  } catch {
    // the recording broke off: its names are in the old transcript, if there is one
    return [];
  }
}
function countLines(dir: string): number {
  try {
    return (JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8')) as { lines: unknown[] }).lines.length;
  } catch {
    return 0;
  }
}

/** A recording that broke off can have its sound in parts, which the recorder puts together. */
function joinParts(exe: string, dir: string): Promise<void> {
  if (!readdirSync(dir).some((f) => /^(me|them)\.\d+\.\w+$/.test(f))) return Promise.resolve();
  return new Promise((r) => execFile(exe, ['join', '--dir', dir], { windowsHide: true }, () => r()));
}

/** Named after the time like any other. Two recordings can be from the same second, and neither may land in the other's folder. */
function newFolder(places: string[], startedAt: number): string {
  const name = stamp(new Date(startedAt));
  let free = name;
  for (let n = 2; places.some((p) => existsSync(path.join(p, free))); n++) free = `${name} (${n})`;
  return meetingFolder(places, free).dir;
}

function log(dir: string, notes: string[]): void {
  try {
    appendFileSync(path.join(dir, 'log.txt'), notes.map((n) => `${new Date().toISOString()} ${n}\n`).join(''));
  } catch {
    /* never worth failing for */
  }
}
