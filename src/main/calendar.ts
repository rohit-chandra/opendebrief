// The user's calendar, and what to know before each of its next meetings. The calendar is only read: nothing about the user's
// meetings is sent anywhere. What it says stays in memory; only the sign-in or the link is kept, locked by the system.

import { appendFileSync, mkdirSync, promises as fs, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { brief, doneOf, marked, type Brief, type Past } from '../brief/brief';
import { marks } from './done';
import type { Event, Me } from '../calendar/event';
import { address, download, events as linked, onlyBusy, owner } from '../calendar/link';
import { events, renew, signIn, type Keys, type Places } from '../calendar/microsoft';
import { SignedOut, type Fetch } from '../jira/oauth';
import type { Task } from '../minutes/minutes';
import { othersIn, type CallSample } from '../names/attribute';
import { replaceFile } from './folder';
import { changed, type PastMeeting } from './history';
import type { Safe } from './jira';
import { savedMinutes } from './minutes';

export interface CalendarState {
  /** off: not connected. waiting: the browser is open for the sign-in. reading: for the first time */
  step: 'off' | 'waiting' | 'reading' | 'on';
  way: 'microsoft' | 'link' | null;
  /** people can sign in with Microsoft: OpenDebrief is registered there */
  microsoft: boolean;
  /** whose calendar it is, when it says so */
  who: string | null;
  error: string | null;
  /** the connection is kept for the next time the app opens */
  kept: boolean;
  /** show the brief on the screen shortly before a meeting */
  tell: boolean;
  /** the next meetings, the first one first */
  next: Brief[];
}
interface Saved {
  way?: 'microsoft' | 'link';
  /** the keys or the link, locked */
  secret?: string;
  tell?: boolean;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const AHEAD_MS = 7 * DAY;
const MOST_NEXT = 6;
/** somebody who is late still wants the brief */
const LATE_MS = 10 * MINUTE;
export const TELL_MS = 5 * MINUTE;
const READ_MS = 5 * MINUTE;
const EARLY_MS = 2 * MINUTE;
/** who was in a call but said nothing is in a large file, so it is read only for the newest meetings */
const LOOKED_AT = 60;
const ONLY_BUSY = 'This link only says when you are busy. A brief needs the titles of your meetings, so publish your calendar with “Can view all details”, or ask your IT to allow that.';
const NAMELESS = /^(You|Speaker \d+|Other side)$/;

export class CalendarAccount {
  readonly state: CalendarState;
  private readonly file: string;
  private saved: Saved = {};
  private keys: Keys | null = null;
  private link: string | null = null;
  private all: Event[] = [];
  private readonly known = new Map<string, { key: string; past: Past }>();
  private readonly told = new Set<string>();
  private signing?: { stop: AbortController; url: string | null };
  /** counts connections, so that an answer from an earlier one is dropped */
  private turn = 0;
  private readAt = 0;
  private renewing?: Promise<Keys>;
  private looking?: Promise<void>;
  private again = false;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly o: {
      data: string;
      client: string;
      places: Places;
      /** a link to this computer is fine */
      test: boolean;
      fetch: Fetch;
      safe: Safe;
      open(url: string): void;
      raise(): void;
      changed(): void;
      myName(): string;
      meetings(): Promise<PastMeeting[]>;
      /** nothing is being recorded: a recording needs the computer, and nobody reads a brief then */
      free(): boolean;
      /** it is nearly time */
      tell(brief: Brief): void;
      now?(): number;
    },
  ) {
    this.file = path.join(o.data, 'calendar.json');
    try {
      const saved: unknown = JSON.parse(readFileSync(this.file, 'utf8'));
      if (saved && typeof saved === 'object') this.saved = saved;
    } catch {
      /* never connected */
    }
    const { way, secret, tell } = this.saved;
    this.state = { step: way && secret ? 'reading' : 'off', way: way && secret ? way : null, microsoft: !!o.client, who: null, error: null, kept: true, tell: tell !== false, next: [] };
  }

  private now(): number {
    return this.o.now?.() ?? Date.now();
  }

  /** the app has opened */
  async start(): Promise<void> {
    this.timer = setInterval(() => void this.tick(), 15_000);
    if (this.state.step !== 'reading') return;
    let secret: string | null = null;
    try {
      secret = this.o.safe.open(this.saved.secret!);
      if (this.saved.way === 'microsoft') this.keys = secret ? (JSON.parse(secret) as Keys) : null;
      else this.link = secret;
    } catch {
      /* the safe is another one now */
    }
    if (!this.keys && !this.link) return this.off('Connect your calendar again.');
    await this.read();
  }
  close(): void {
    clearInterval(this.timer);
    this.cancel();
  }

  async tick(): Promise<void> {
    if (this.state.step !== 'on' || !this.o.free()) return;
    if (this.now() - this.readAt >= READ_MS) await this.read();
    else if (this.state.next.length && this.now() - this.lookedAt >= MINUTE) await this.look();
    this.remind();
  }
  private lookedAt = 0;

  private remind(): void {
    if (!this.state.tell || !this.o.free()) return;
    const soon = this.state.next.find((b) => b.start > this.now() && b.start - this.now() <= TELL_MS && !this.told.has(`${b.id} ${b.start}`));
    if (!soon) return;
    this.told.add(`${soon.id} ${soon.start}`);
    this.o.tell(soon);
  }

  async signIn(): Promise<void> {
    if (this.signing || !this.o.client) return;
    const signing = (this.signing = { stop: new AbortController(), url: null as string | null });
    const turn = ++this.turn;
    Object.assign(this.state, { step: 'waiting', error: null });
    this.o.changed();
    try {
      const keys = await signIn(
        this.o.fetch,
        this.o.places,
        this.o.client,
        (url) => {
          signing.url = url;
          this.o.open(url);
        },
        signing.stop.signal,
        () => this.now(),
      );
      if (turn !== this.turn) return;
      this.keys = keys;
      this.link = null;
      this.keep('microsoft', JSON.stringify(keys));
      this.o.raise();
    } catch (e) {
      if (turn !== this.turn) return;
      this.state.step = 'off';
      if (!signing.stop.signal.aborted) this.state.error = this.said(e);
      return;
    } finally {
      if (this.signing === signing) this.signing = undefined;
      this.o.changed();
    }
    await this.read();
  }
  /** the browser's page was closed by mistake */
  openAgain(): void {
    if (this.signing?.url) this.o.open(this.signing.url);
  }
  cancel(): void {
    this.signing?.stop.abort();
  }

  /** Reads the calendar at this link, and keeps it only if that works. */
  async connect(typed: string): Promise<void> {
    if (this.signing || this.state.step === 'reading' || this.state.step === 'on') return;
    const url = address(typed, this.o.test);
    if (!url) {
      this.state.error = 'This is not a calendar link. It begins with https:// and usually ends in .ics.';
      return this.o.changed();
    }
    const turn = ++this.turn;
    this.link = url;
    this.keys = null;
    await this.read();
    if (turn !== this.turn) return;
    // read() has put the state on "on" only if it worked
    if ((this.state as CalendarState).step === 'on') this.keep('link', url);
    else this.link = null;
    this.o.changed();
  }

  /** forgets the calendar */
  off(error: string | null = null): void {
    this.turn++;
    this.keys = this.link = null;
    this.renewing = undefined;
    this.all = [];
    this.told.clear();
    this.known.clear();
    delete this.saved.way;
    delete this.saved.secret;
    this.save();
    Object.assign(this.state, { step: 'off', way: null, who: null, error, next: [] });
    this.o.changed();
  }

  tell(on: boolean): void {
    this.state.tell = this.saved.tell = on;
    this.save();
    this.o.changed();
  }

  /** from the network, and then what is known about each meeting */
  async read(): Promise<void> {
    const turn = this.turn;
    const first = this.state.step !== 'on';
    if (first) {
      Object.assign(this.state, { step: 'reading', way: this.keys ? 'microsoft' : 'link', error: null });
      this.o.changed();
    }
    this.readAt = this.now();
    try {
      const [from, to] = [this.now() - LATE_MS, this.now() + AHEAD_MS];
      let all: Event[];
      let who: string | null;
      if (this.keys) {
        all = await this.asMe((keys) => events(this.o.fetch, this.o.places, keys, this.me(), from, to));
        who = this.keys?.email ?? null;
      } else {
        const text = await download(this.o.fetch, this.link!);
        if (onlyBusy(text)) throw new Error(ONLY_BUSY);
        all = linked(text, this.me(), from, to);
        who = owner(text);
      }
      if (turn !== this.turn) return;
      this.all = all;
      Object.assign(this.state, { who, error: null });
      await this.look();
      if (turn !== this.turn) return;
      this.state.step = 'on';
    } catch (e) {
      if (turn !== this.turn) return;
      if (e instanceof SignedOut) return this.off(e.message);
      this.state.error = this.said(e);
      // without a network, what was read before still counts. A calendar that was kept is tried again
      if (first) this.state.step = this.saved.secret || this.keys ? 'on' : 'off';
    }
    this.o.changed();
  }

  private me(): Me {
    return { names: [this.o.myName(), this.keys?.name ?? ''].filter(Boolean), emails: this.keys?.email ? [this.keys.email] : [] };
  }

  private async asMe<T>(ask: (keys: Keys) => Promise<T>): Promise<T> {
    if (this.now() >= this.keys!.expiresAt - EARLY_MS) await this.renew();
    const { access } = this.keys!;
    try {
      return await ask(this.keys!);
    } catch (e) {
      // a key can end early
      if (!(e instanceof SignedOut) || this.keys?.access !== access) throw e;
      await this.renew();
      return ask(this.keys!);
    }
  }
  private async renew(): Promise<void> {
    const turn = this.turn;
    this.renewing ??= renew(this.o.fetch, this.o.places, this.o.client, this.keys!, () => this.now()).finally(() => (this.renewing = undefined));
    const keys = await this.renewing;
    if (turn !== this.turn) throw new Error('cancelled');
    this.keys = keys;
    this.keep('microsoft', JSON.stringify(keys));
  }

  /** What the recorded meetings say about the next ones. Asked for while it looks, it looks once more. */
  look(): Promise<void> {
    if (this.looking) {
      this.again = true;
      return this.looking;
    }
    return (this.looking = this.lookNow().finally(() => {
      this.looking = undefined;
      if (this.again) {
        this.again = false;
        void this.look();
      }
    }));
  }
  private async lookNow(): Promise<void> {
    const turn = this.turn;
    this.lookedAt = this.now();
    const now = this.now();
    const next = this.all.filter((e) => e.start > now - LATE_MS && e.end > now).slice(0, MOST_NEXT);
    const past = next.length ? await this.past() : [];
    if (turn !== this.turn) return;
    this.state.next = next.map((e) => brief(e, past, now));
    this.o.changed();
  }

  /** Every recorded meeting. Only those that changed are read again. */
  private async past(): Promise<Past[]> {
    const rows = (await this.o.meetings()).filter((m) => m.text === 'some');
    const here = new Set(rows.map((m) => m.dir));
    for (const dir of this.known.keys()) if (!here.has(dir)) this.known.delete(dir);
    const out: Past[] = [];
    for (const [i, m] of rows.entries()) {
      const stat = (name: string) => fs.stat(path.join(m.dir, name)).then((s) => s.mtimeMs, () => 0);
      const key = [await changed(m.dir), await stat('done.json'), await stat('minutes.md'), i < LOOKED_AT, this.o.myName()].join();
      let known = this.known.get(m.dir);
      if (known?.key !== key) {
        const minutes = savedMinutes(m.dir);
        const md = minutes?.tasks.length ? await fs.readFile(path.join(m.dir, 'minutes.md'), 'utf8').catch(() => '') : '';
        const silent = i < LOOKED_AT ? othersIn(await samples(m.dir), { myNames: [this.o.myName()] }) : [];
        const people = [...new Set([...m.people, ...silent])].filter((p) => !NAMELESS.test(p));
        known = { key, past: { dir: m.dir, startedAt: m.startedAt, title: m.title, people, about: m.about, minutes, done: minutes ? doneOf(minutes.tasks, marks(m.dir), md) : [] } };
        this.known.set(m.dir, known);
      }
      out.push(known.past);
    }
    return out;
  }

  /** whether a brief that is shown has this meeting in it */
  has(dir: unknown): boolean {
    return this.state.next.some((b) => b.last?.dir === dir || b.tasks.some((t) => t.dir === dir) || b.people.some((p) => p.met?.dir === dir));
  }

  /** A task was ticked, or its tick was taken away. It stays in the brief until the next look, so that a slip can be undone. */
  done(dir: unknown, task: unknown, on: boolean): void {
    const shown = this.state.next.flatMap((b) => b.tasks).filter((t) => t.dir === dir && t.task === task);
    const t: Task | undefined = shown.length ? savedMinutes(dir as string)?.tasks[task as number] : undefined;
    // the summary was written again meanwhile
    if (!t || t.text !== shown[0].text) return void this.look();
    try {
      replaceFile(path.join(dir as string, 'done.json'), JSON.stringify(marked(marks(dir as string), t, on), null, 2));
      for (const s of shown) s.done = on;
    } catch (e) {
      this.state.error = `The tick could not be saved in ${dir as string}: ${(e as Error).message}`;
    }
    // the next look is a minute away, and not while it is being read
    this.lookedAt = this.now();
    this.o.changed();
  }

  private keep(way: 'microsoft' | 'link', secret: string): void {
    const locked = this.o.safe.lock(secret);
    this.state.kept = !!locked;
    if (locked) Object.assign(this.saved, { way, secret: locked });
    else {
      delete this.saved.way;
      delete this.saved.secret;
    }
    this.save();
  }
  private save(): void {
    try {
      if (!Object.keys(this.saved).length) return rmSync(this.file, { force: true });
      mkdirSync(this.o.data, { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved), { mode: 0o600 });
      renameSync(`${this.file}.tmp`, this.file);
    } catch (e) {
      this.log(`could not save: ${(e as Error).message}`);
    }
  }

  private said(e: unknown): string {
    const m = e instanceof Error ? e.message : String(e);
    this.log(m);
    const hosts = this.keys || !this.link ? 'login.microsoftonline.com and graph.microsoft.com' : new URL(this.link).host;
    return /net::|fetch failed|ENOTFOUND|ECONN|aborted due to timeout/.test(m) ? `Your calendar could not be reached. Check your connection, or ask IT to allow ${hosts}.` : m;
  }
  /** what went wrong, for people who ask for help. Never the link, a key, a name or a title */
  private log(what: string): void {
    try {
      appendFileSync(path.join(this.o.data, 'calendar.log'), `${new Date().toISOString()} ${what.replace(/https?:\/\/\S+/g, '(address)')}\n`);
    } catch {
      /* never worth failing for */
    }
  }
}

async function samples(dir: string): Promise<CallSample[]> {
  try {
    const x: unknown = JSON.parse(await fs.readFile(path.join(dir, 'call-window.json'), 'utf8'));
    return Array.isArray(x) ? (x as CallSample[]).filter((s) => Array.isArray(s?.participants)) : [];
  } catch {
    return [];
  }
}
