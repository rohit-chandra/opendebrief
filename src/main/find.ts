// Search and questions across past meetings. The words of the meetings are kept in memory while the list is open; the
// model that answers runs in its own process, which ends a few minutes after the last question.

import { fork, type ChildProcess } from 'node:child_process';
import { constants, cpus, setPriority } from 'node:os';
import type { FromAnswerer, ToAnswerer } from '../ask/answerer';
import { answerPrompt, kept, readAim, readAnswer, type Prompt, type Said, type Source } from '../ask/ask';
import { passages, prepare, search, type Doc, type Passage, type Results } from '../find/find';
import type { Line } from '../types';
import type { Note } from '../notes';
import { speakerLabel } from '../transcript';
import { changed, readMeeting, type PastMeeting } from './history';
import { savedMinutes } from './minutes';

/** what a question is about: the call that is being recorded, the meeting in the window, or every meeting */
export type About = 'call' | 'meeting' | 'all';
/** model: there is no summary model on this computer yet, which also answers questions. later: it waits for the end of the call. none: the meetings don't say. */
export type AnswerStep = 'model' | 'later' | 'looking' | 'writing' | 'done' | 'none' | 'failed';
export interface Answer {
  question: string;
  about: About;
  step: AnswerStep;
  why: string;
  said: { text: string; from: Source[] }[];
}
export interface FindState {
  query: string;
  /** null while there is nothing to look for */
  results: Results | null;
  answer: Answer | null;
}
/** the call that is being recorded, as far as it is written down */
export interface Going {
  dir: string;
  startedAt: number;
  title: string | null;
  lines: Line[];
  notes: Note[];
}

/** characters of the meetings that the model reads for one answer: about 20 seconds of reading for a laptop without a graphics card */
const MOST = 5500;
/** a question is often followed by another one */
const IDLE_MS = 3 * 60_000;
/** an answerer that says nothing for this long is stuck */
const SILENT_MS = 5 * 60_000;
/** when the model finds no answer, it reads this many of the best passages once more: with less around them it misses less */
const CLOSER = 2;
const LONGEST = 300;

export class Finder {
  readonly state: FindState = { query: '', results: null, answer: null };
  private list: PastMeeting[] = [];
  private readonly docs = new Map<string, { key: string; doc: Doc }>();
  private latest = 0;
  /** the search is only in these meetings */
  private only: Set<string> | null = null;
  /** the folder of the meeting that the question is about; null: all of them */
  private dir: string | null = null;
  /** the model was started beside a recording, so it takes less of the computer */
  private modest = false;
  private child?: ChildProcess;
  /** the model that the child has loaded */
  private loaded = '';
  private id = 0;
  private prompt: Prompt | null = null;
  /** what to read once more if there is no answer in all of it */
  private closer: Passage[] = [];
  private timer?: NodeJS.Timeout;
  /** false once the graphics card let an answerer down */
  private gpu = true;

  constructor(
    private readonly o: {
      script: string;
      node?: string;
      model(): string | null;
      hold(): void;
      release(): void;
      waiting(): boolean;
      changed(): void;
      /** the call that is being recorded */
      going(): Going | null;
      /** the computer can answer now. While recording, only if the live text can spare it */
      able(): boolean;
    },
  ) {}

  /** The meetings there are now: what gets searched. */
  async open(list: PastMeeting[]): Promise<void> {
    this.list = list.filter((m) => m.text === 'some');
    const here = new Set(this.list.map((m) => m.dir));
    for (const dir of this.docs.keys()) if (!here.has(dir)) this.docs.delete(dir);
    if (this.state.query.trim()) await this.search(this.state.query);
    // a name can have been corrected in the meeting that was just read
    for (const { from } of this.state.answer?.said ?? []) {
      for (const f of from) if (f.kind === 'line' && f.line !== null) f.who = this.docs.get(f.dir)?.doc.entries[f.line]?.who ?? f.who;
    }
    this.o.changed();
  }

  /** Forgets the search and the answer. */
  clear(): void {
    this.latest++;
    this.only = null;
    this.drop();
    Object.assign(this.state, { query: '', results: null });
  }

  /** A recording begins and needs the computer: the memory is given back, and a question waits for the end of the call. */
  yield(): void {
    this.docs.clear();
    const a = this.state.answer;
    if (this.busy) {
      this.drop();
      this.state.answer = { ...a!, step: 'later', said: [] };
    }
    this.end();
    this.o.changed();
  }
  /** The live text falls behind: what is being answered beside it waits for the end of the call. */
  spare(): void {
    if (this.busy) this.yield();
  }
  /** The recording is over: a question may have been waiting for that. */
  resume(): void {
    // it had less of the computer than it can get now
    if (this.modest && !this.busy) this.end();
    if (this.state.answer?.step === 'later') this.again();
  }
  /** the question once more, about the same meeting */
  private again(): void {
    const { question, about } = this.state.answer!;
    this.ask(question, about, this.dir);
  }

  close(): void {
    this.clear();
    this.docs.clear();
    this.list = [];
    this.end();
  }

  /** only: the folders of the meetings to look in, when that isn't all of them */
  async search(query: string, only: Set<string> | null = this.only): Promise<void> {
    const mine = ++this.latest;
    query = query.slice(0, LONGEST);
    this.state.query = query;
    this.only = only;
    if (!query.trim()) this.state.results = null;
    this.o.changed();
    const docs = await this.read();
    // something else was typed meanwhile
    if (mine !== this.latest) return;
    this.state.results = query.trim() ? search(only ? docs.filter((d) => only.has(d.dir)) : docs, query) : null;
    this.o.changed();
  }

  /** Every meeting, ready to search. Only those that changed are read again, one after the other, so the app stays quick. */
  private async read(): Promise<Doc[]> {
    const out: Doc[] = [];
    for (const { dir } of this.list) {
      const key = await changed(dir);
      let known = this.docs.get(dir);
      if (known?.key !== key) {
        const m = await readMeeting(dir);
        if (!m?.lines.length) continue;
        known = { key, doc: prepare({ ...m, minutes: savedMinutes(dir) }) };
        this.docs.set(dir, known);
      }
      out.push(known.doc);
    }
    return out;
  }

  /** dir: the folder of the meeting it is about, unless that is all of them */
  ask(question: string, about: About = 'all', dir: string | null = null): void {
    question = question.trim().slice(0, LONGEST);
    if (!question) return;
    this.drop();
    const model = this.o.model();
    this.dir = about === 'all' ? null : dir;
    const able = this.o.able();
    this.state.answer = { question, about, step: !model ? 'model' : able ? 'looking' : 'later', why: '', said: [] };
    if (model && able) this.begin(model);
    this.o.changed();
  }
  /** a model was chosen or downloaded: a question may have been waiting for it */
  ready(): void {
    if (this.state.answer?.step === 'model' && this.o.model()) this.again();
  }
  /** Another page: an answer that is complete was read. One that is still to come goes along. */
  leave(): void {
    if (this.state.answer && !this.busy && this.state.answer.step !== 'later') this.state.answer = null;
  }
  /** This meeting was deleted, and is no longer in the list: no answer may quote it. A question about all meetings that is still being answered starts over. */
  gone(dir: string): void {
    const a = this.state.answer;
    if (!a) return;
    if (this.dir === dir || a.said.some((s) => s.from.some((f) => f.dir === dir))) this.forget();
    else if (this.busy && !this.dir) this.again();
  }
  /** the answer was read, or is not wanted */
  forget(): void {
    this.drop();
    this.o.changed();
  }

  /** What is being answered is not wanted any more. The model stays loaded for the next question. */
  private drop(): void {
    const running = this.busy;
    this.state.answer = null;
    this.id++;
    if (!running) return;
    this.send({ t: 'stop' });
    this.rest();
  }
  private get busy(): boolean {
    return this.state.answer?.step === 'looking' || this.state.answer?.step === 'writing';
  }

  private begin(model: string): void {
    // two models at once are too much for most computers, and somebody is waiting for this one
    this.o.hold();
    const modest = !!this.o.going();
    if (this.child && (this.loaded !== model || this.modest !== modest)) this.stop();
    this.modest = modest;
    this.child ??= this.start(model);
    this.prompt = null;
    this.listen();
    this.send({ t: 'aim', id: this.id, question: this.state.answer!.question });
  }

  private start(model: string): ChildProcess {
    const child = fork(this.o.script, [], { ...(this.o.node ? { execPath: this.o.node } : {}), stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    this.loaded = model;
    const { gpu } = this;
    let why = '';
    let said = '';
    child.stderr!.on('data', (d) => (said = (said + String(d)).slice(-500)));
    child.on('error', (e) => (why = e.message));
    child.on('message', (m: FromAnswerer) => {
      if (this.child !== child) return;
      if (m.t === 'error') why = m.message;
      else this.hear(m);
    });
    child.on('close', (code) => {
      // ended here, not by a fault
      if (this.child !== child) return;
      this.child = undefined;
      clearTimeout(this.timer);
      const waiting = this.busy;
      if (waiting && gpu) {
        // graphics drivers are the usual reason; the processor alone is slower but always works
        this.gpu = false;
        return this.begin(model);
      }
      if (waiting) this.settle('failed', why || said.trim().split('\n').at(-1) || `It stopped (code ${code}).`);
      this.o.release();
    });
    const cores = cpus().length;
    // beside a recording the speech model comes first, and so does the call itself
    if (this.modest && child.pid)
      try {
        setPriority(child.pid, constants.priority.PRIORITY_LOW);
      } catch {
        /* it then only takes fewer cores */
      }
    this.sendTo(child, { t: 'load', model, gpu, threads: this.modest ? Math.max(1, Math.floor(cores / 4)) : Math.max(Math.min(4, cores), Math.floor(cores / 2)) });
    return child;
  }

  private hear(m: Exclude<FromAnswerer, { t: 'error' }>): void {
    if (this.busy) this.listen();
    if (m.t === 'loaded' || m.t === 'alive' || m.id !== this.id || !this.busy) return;
    const a = this.state.answer!;
    if (m.t === 'aim') return void this.look(m.id, a.question, m.text);
    const { sources } = this.prompt!;
    const said = readAnswer(m.text, sources);
    const show = (list: Said[]) => list.map((s) => ({ text: s.text, from: s.from.map((i) => sources[i]) }));
    if (m.t === 'text') {
      a.step = said.length ? 'writing' : 'looking';
      a.said = show(said);
      return this.o.changed();
    }
    a.said = show(kept(said, sources));
    if (!a.said.length && this.closer.length) {
      const best = this.closer;
      this.closer = [];
      return this.put(a.question, best);
    }
    this.settle(a.said.length ? 'done' : 'none');
  }

  /** the one meeting that a question is about: from the call that is going on, or from its folder */
  private async one(dir: string): Promise<Doc[]> {
    const now = this.o.going();
    if (now?.dir === dir) return now.lines.length ? [prepare({ ...now, people: [...new Set(now.lines.map(speakerLabel))].filter((p) => p !== 'Other side'), minutes: null })] : [];
    const m = await readMeeting(dir);
    return m?.lines.length ? [prepare({ ...m, minutes: savedMinutes(dir) })] : [];
  }

  private async look(id: number, question: string, aim: string): Promise<void> {
    const { dir } = this;
    const docs = dir ? await this.one(dir) : await this.read();
    if (id !== this.id) return;
    // in one meeting, "yesterday" is something that was said there
    const found = passages(docs, question, { ...readAim(aim, question), ...(dir ? { time: null, latest: false } : {}) }, MOST);
    if (!found.length) return this.settle('none');
    this.closer = found.length > CLOSER ? found.slice(0, CLOSER) : [];
    this.put(question, found);
  }
  private put(question: string, found: Passage[]): void {
    this.prompt = answerPrompt(question, found);
    this.send({ t: 'answer', id: this.id, prompt: this.prompt.text, sources: this.prompt.sources.length });
  }

  private settle(step: AnswerStep, why = ''): void {
    Object.assign(this.state.answer!, { step, why });
    this.rest();
    this.o.changed();
  }

  private send(m: ToAnswerer): void {
    if (this.child) this.sendTo(this.child, m);
  }
  private sendTo(child: ChildProcess, m: ToAnswerer): void {
    if (child.connected) child.send(m, () => {});
  }

  private listen(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.settle('failed', 'It took too long.');
      this.end();
    }, SILENT_MS);
  }
  /** nothing to do: the model goes in a while, or at once when a summary waits for the memory */
  private rest(): void {
    clearTimeout(this.timer);
    if (this.child) this.timer = setTimeout(() => this.end(), this.o.waiting() ? 0 : IDLE_MS);
  }
  private stop(): void {
    const { child } = this;
    this.child = undefined;
    child?.kill();
  }
  private end(): void {
    clearTimeout(this.timer);
    this.id++;
    if (!this.child) return;
    this.stop();
    this.o.release();
  }
}
