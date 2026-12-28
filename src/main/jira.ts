// The user's Jira account, and the tickets made from a meeting's tasks. Nothing is sent to Jira but the tickets the user approved, and
// the searches in the fields they type in.

import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { BOARDS, Jira, type Board, type Person, type Project, type Site, type Sprint } from '../jira/jira';
import { Mcp, Refused, Unsure } from '../jira/mcp';
import { giveBack, renew, SignedOut, signIn, type Fetch, type Keys } from '../jira/oauth';
import { description, isTicket, samePerson, ticketsOf, type Ticket } from '../jira/tickets';
import { ME, type Made, type TicketAsk } from '../agents/ask';
import type { Minutes } from '../minutes/minutes';
import type { Line } from '../types';

/** a ticket as the user approved it */
export interface Draft {
  /** which task, counted from 0 */
  task: number;
  title: string;
  assignee: string | null;
  due: string | null;
}
export interface Order {
  drafts: Draft[];
  /** put what was said into the ticket */
  quote: boolean;
}
export interface JiraState {
  /** in: signed in. waiting: the browser is open. loading: reading the sites and projects */
  step: 'out' | 'waiting' | 'loading' | 'in';
  error: string | null;
  /** the coding agent that makes the tickets with its own Jira connection, so nobody signs in here */
  via: string | null;
  /** an agent that could be asked to: it is chosen for the summaries. jira: it has a Jira connection. null: not known yet */
  agent: { name: string; jira: boolean | null } | null;
  me: Person | null;
  sites: Site[];
  site: Site | null;
  project: Project | null;
  types: string[];
  type: string | null;
  /** the project's boards, or the first of very many */
  boards: Board[];
  board: Board | null;
  /** null: the board has none */
  sprints: Sprint[] | null;
  /** where the tickets go. null: they wait in the backlog */
  sprint: Sprint | null;
  /** reading the board's sprints */
  reading: boolean;
  /** the sign-in is kept for the next time the app opens */
  kept: boolean;
  /** for the meeting in the window, one for each task */
  tickets: (Ticket | null)[];
  /** tasks that are being sent now, and why others could not be */
  sending: number[];
  problems: Record<number, string>;
}
export interface Meeting {
  dir: string;
  title: string;
  startedAt: number;
  lines: Line[];
  minutes: Minutes;
}

/** the coding agent that writes the summaries, as far as tickets go */
export interface Helper {
  name: string;
  /** its Jira connection, by the name it has there, or null */
  jira(): Promise<string | null>;
  make(server: string, all: TicketAsk[], project: string, type: string): Promise<Made[]>;
}

interface Saved {
  /** the user wants to sign in here, also when an agent could make the tickets */
  own?: boolean;
  /** where an agent's tickets went the last time */
  through?: { project: string; type: string };
  keys?: string;
  site?: Site;
  project?: Project;
  type?: string;
  board?: Board;
  /** as it was when it was chosen: the running one stands for the running one of the day */
  sprint?: Sprint;
}
/** the system's own safe for passwords. null: it has none, so the sign-in is not kept */
export interface Safe {
  lock(text: string): string | null;
  open(locked: string): string | null;
}

/** what every Jira has, for an agent to go by */
const KINDS = ['Task', 'Story', 'Bug'];
/** a key is renewed this long before it ends */
const EARLY_MS = 2 * 60_000;
// without tools=all the server names only a few tools, and those for projects and people are not among them
export const JIRA_SERVER = 'https://mcp.atlassian.com/v2/mcp?tools=all';
/** what the transcript calls people it has no name for */
const NOBODY = /^(Speaker \d+|Other side)$/;
const clean = (s: string) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();

const NO_BOARD: Pick<JiraState, 'boards' | 'board' | 'sprints' | 'sprint' | 'reading'> = { boards: [], board: null, sprints: null, sprint: null, reading: false };

export class JiraAccount {
  readonly state: JiraState = { step: 'out', error: null, via: null, agent: null, me: null, sites: [], site: null, project: null, types: [], type: null, ...NO_BOARD, kept: true, tickets: [], sending: [], problems: {} };
  private readonly file: string;
  private saved: Saved = {};
  private keys: Keys | null = null;
  private renewing?: Promise<Keys>;
  private jira?: Jira;
  private signing?: { stop: AbortController; url: string | null };
  private shown: string | null = null;
  /** the agent's own Jira connection */
  private helper?: { by: Helper; server: string };
  /** people in the meeting, whom an agent can look up */
  private names: string[] = [];
  /** what tickets.json says for the last meeting that was asked for */
  private known?: { dir: string; tickets: Ticket[] };
  /** counts sign-ins and sign-outs, so that an answer from before one is dropped */
  private turn = 0;
  private picking = 0;
  /** the sign-in whose sites are being read */
  private loading: number | null = null;

  constructor(private readonly o: { data: string; server: string; fetch: Fetch; safe: Safe; helper?(): Helper | null; open(url: string): void; raise(): void; changed(): void }) {
    this.file = path.join(o.data, 'jira.json');
    try {
      const saved: unknown = JSON.parse(readFileSync(this.file, 'utf8'));
      if (saved && typeof saved === 'object') this.saved = saved;
    } catch {
      /* never signed in */
    }
    if (this.saved.keys) this.state.step = 'loading';
  }

  /** the state for the window, with the tickets of the meeting it shows */
  show(dir: string | undefined, tasks: Minutes['tasks'] | undefined, discarded?: Minutes['discarded']): JiraState {
    if (this.shown !== (dir ?? null)) {
      this.shown = dir ?? null;
      if (!this.state.sending.length) this.state.problems = {};
    }
    if (dir && this.known?.dir !== dir) this.known = { dir, tickets: readable(dir) };
    this.state.tickets = dir && tasks?.length ? ticketsOf(tasks, this.known!.tickets, discarded) : [];
    return this.state;
  }
  /** a task was discarded or put back, so the others have new places */
  renumbered(): void {
    this.state.problems = {};
  }

  /** its tickets.json was changed by the app itself */
  forget(dir: string): void {
    if (this.known?.dir === dir) this.known = undefined;
  }

  /** the review was opened: read what it needs, once */
  async load(): Promise<void> {
    const by = this.o.helper?.() ?? null;
    if (this.state.agent?.name !== by?.name) this.state.agent = by && { name: by.name, jira: null };
    if (this.state.via && by?.name !== this.state.via) this.leave();
    if (by && !this.saved.own) {
      if (this.state.via || this.loading === this.turn || this.signing) return;
      const turn = (this.loading = ++this.turn);
      this.state.step = 'loading';
      this.state.error = null;
      this.o.changed();
      const server = await by.jira().catch(() => null);
      if (turn !== this.turn) return;
      this.loading = null;
      this.state.agent = { name: by.name, jira: !!server };
      if (server) {
        this.helper = { by, server };
        const last = this.saved.through;
        Object.assign(this.state, { step: 'in', via: by.name, me: { id: ME, name: 'You' }, sites: [], site: null, project: last ? { key: last.project, name: last.project } : null, types: KINDS, type: last?.type ?? KINDS[0], ...NO_BOARD });
        return this.o.changed();
      }
      this.state.step = this.keys || this.saved.keys ? 'loading' : 'out';
      this.o.changed();
    }
    // not before it is needed: a Mac asks its owner before it opens the safe
    if (!this.keys && this.saved.keys) {
      try {
        this.keys = JSON.parse(this.o.safe.open(this.saved.keys) ?? 'null') as Keys | null;
      } catch {
        /* the safe is another one now */
      }
      if (!this.keys) return this.signOut('Sign in to Jira again.');
    }
    if (!this.keys || this.state.step === 'in' || this.loading === this.turn) return;
    const turn = (this.loading = this.turn);
    this.state.step = 'loading';
    this.state.error = null;
    this.o.changed();
    try {
      const jira = (this.jira ??= this.connect());
      await jira.allowed();
      const [sites, me] = await Promise.all([jira.sites(), jira.me().catch(() => null)]);
      if (turn !== this.turn) return;
      if (!sites.length) throw new Refused('This account has no Jira site that OpenDebrief may use. Sign out, and sign in with your work account.');
      Object.assign(this.state, { sites, me, step: 'in' });
      const site = sites.find((s) => s.id === this.saved.site?.id) ?? sites[0];
      const project = site.id === this.saved.site?.id ? this.saved.project : undefined;
      this.state.site = site;
      if (project) await this.project(project);
    } catch (e) {
      if (turn === this.turn) this.failed(e);
    } finally {
      if (this.loading === turn) this.loading = null;
      this.o.changed();
    }
  }

  /** back to the user's own sign-in, as it was */
  private leave(): void {
    this.turn++;
    this.helper = undefined;
    Object.assign(this.state, { step: this.keys || this.saved.keys ? 'loading' : 'out', via: null, error: null, me: null, project: null, types: [], type: null, ...NO_BOARD });
  }
  /** Who makes the tickets: the agent, or the user's own sign-in here */
  async through(agent: boolean): Promise<void> {
    if (this.state.sending.length || !this.saved.own === agent) return;
    this.saved.own = !agent;
    this.save();
    this.signing?.stop.abort();
    this.leave();
    this.o.changed();
    await this.load();
  }

  async signIn(): Promise<void> {
    if (this.signing || this.keys) return;
    const signing = (this.signing = { stop: new AbortController(), url: null as string | null });
    const turn = ++this.turn;
    this.state.step = 'waiting';
    this.state.error = null;
    this.o.changed();
    try {
      const keys = await signIn(
        this.o.fetch,
        this.o.server,
        (url) => {
          signing.url = url;
          this.o.open(url);
        },
        signing.stop.signal,
      );
      if (turn !== this.turn) return;
      this.keep(keys);
      this.o.raise();
    } catch (e) {
      if (turn !== this.turn) return;
      this.state.step = 'out';
      if (!signing.stop.signal.aborted) this.state.error = said(e);
    } finally {
      if (this.signing === signing) this.signing = undefined;
      this.o.changed();
    }
    if (this.keys) await this.load();
  }
  /** the browser's page was closed by mistake */
  openAgain(): void {
    if (this.signing?.url) this.o.open(this.signing.url);
  }
  cancel(): void {
    this.signing?.stop.abort();
  }

  signOut(error: string | null = null): void {
    this.turn++;
    // without a network it stays valid until Atlassian lets it end
    if (this.keys && !error) void giveBack(this.o.fetch, this.keys).catch(() => {});
    this.keys = null;
    this.jira = undefined;
    this.renewing = undefined;
    delete this.saved.keys;
    this.save();
    Object.assign(this.state, { step: 'out', error, me: null, sites: [], site: null, project: null, types: [], type: null, ...NO_BOARD, problems: {} });
    this.o.changed();
  }

  async site(id: unknown): Promise<void> {
    const site = this.state.sites.find((s) => s.id === id);
    if (!site || site === this.state.site || this.state.sending.length) return;
    this.picking++;
    Object.assign(this.state, { site, project: null, types: [], type: null, ...NO_BOARD, problems: {} });
    this.o.changed();
  }

  async project(project: Project): Promise<void> {
    if (this.state.via && !this.state.sending.length) {
      Object.assign(this.state, { project, problems: {} });
      this.saved.through = { project: project.key, type: this.state.type! };
      this.save();
      return this.o.changed();
    }
    const { site } = this.state;
    if (!site || !this.jira || this.state.sending.length) return;
    const pick = ++this.picking;
    Object.assign(this.state, { project, types: [], type: null, ...NO_BOARD, error: null, problems: {} });
    this.o.changed();
    try {
      const { jira } = this;
      // without its boards a project still takes tickets
      const [types, boards] = await Promise.all([jira.types(site.id, project.key), jira.boards(site.id, project.key, '').catch((e: unknown) => (this.log(`boards: ${said(e)}`), []))]);
      if (pick !== this.picking) return;
      if (!types.length) throw new Refused(`Jira shows no kinds of ticket for ${project.name}. You may not be allowed to make tickets there.`);
      this.state.types = types;
      const last = this.saved.project?.key === project.key && this.saved.site?.id === site.id ? this.saved : {};
      this.state.boards = boards;
      const board = last.board ?? (boards.length === 1 ? boards[0] : null);
      if (board) await this.board(board, last.sprint);
      if (pick !== this.picking) return;
      this.type(types.find((t) => t === last.type) ?? types.find((t) => t.toLowerCase() === 'task') ?? types[0]);
    } catch (e) {
      if (pick !== this.picking) return;
      this.state.project = null;
      this.failed(e);
    }
    this.o.changed();
  }

  type(type: unknown): void {
    const { site, project, types } = this.state;
    if (this.state.via && types.includes(type as string)) {
      this.state.type = type as string;
      if (project) this.saved.through = { project: project.key, type: type as string };
      this.save();
      return this.o.changed();
    }
    if (!site || !project || !types.includes(type as string)) return;
    this.state.type = type as string;
    this.remember();
    this.o.changed();
  }

  /** null: no board, so no sprint either. last: the sprint that was chosen the time before */
  async board(board: Board | null, last?: Sprint): Promise<void> {
    const { site } = this.state;
    if (!site || !this.jira || !this.state.project || this.state.sending.length) return;
    const pick = this.picking;
    Object.assign(this.state, { board, sprints: null, sprint: null, reading: !!board, error: null });
    this.remember();
    this.o.changed();
    if (!board) return;
    const mine = () => pick === this.picking && this.state.board === board;
    try {
      const sprints = await this.jira.sprints(site.id, board.id);
      if (!mine()) return;
      this.state.sprints = sprints;
      this.state.sprint = sprints?.find((s) => s.id === last?.id) ?? (last?.active ? sprints?.find((s) => s.active) : undefined) ?? null;
    } catch (e) {
      if (!mine()) return;
      this.state.board = null;
      this.failed(e);
    }
    this.state.reading = false;
    this.remember();
    this.o.changed();
  }
  /** null: the backlog */
  sprint(id: unknown): void {
    if (this.state.sending.length || this.state.reading) return;
    this.state.sprint = this.state.sprints?.find((s) => s.id === id) ?? null;
    this.remember();
    this.o.changed();
  }
  async boards(search: string): Promise<Board[]> {
    const { project, boards } = this.state;
    const has = (b: Board) => b.name.toLowerCase().includes(search.toLowerCase());
    if (!project || !search || boards.length < BOARDS) return boards.filter(has);
    return (await this.look((jira, site) => jira.boards(site, project.key, search))).filter(has);
  }

  /** for the next meeting. Not before the kind of ticket is known: until then the choice before this one counts */
  private remember(): void {
    const { site, project, type, board, sprint, reading } = this.state;
    if (!site || !project || !type || reading) return;
    Object.assign(this.saved, { site, project, type, board: board ?? undefined, sprint: sprint ?? undefined });
    this.save();
  }

  async projects(search: string): Promise<Project[]> {
    // what is typed is what the agent looks for
    if (this.state.via) return [search, this.saved.through?.project ?? ''].filter((p, i, all) => p && all.indexOf(p) === i).map((p) => ({ key: p, name: p }));
    return this.look((jira, site) => jira.projects(site, search));
  }
  async people(search: string): Promise<Person[]> {
    if (this.state.via) {
      const has = (n: string) => n.toLowerCase().includes(search.toLowerCase());
      const known = this.names.filter(has).map((n) => ({ id: n, name: n }));
      return [...(has('You') ? [this.state.me!] : []), ...known, ...(search && !known.some((p) => p.name.toLowerCase() === search.toLowerCase()) ? [{ id: search, name: search }] : [])];
    }
    const project = this.state.project?.key;
    return project ? this.look((jira, site) => jira.people(site, project, search)) : [];
  }
  /** who the names in the transcript are in Jira; null for each that isn't certain */
  async match(names: string[]): Promise<Record<string, Person | null>> {
    if (this.state.via) {
      this.names = names.filter((n) => n !== 'You' && !NOBODY.test(n));
      return Object.fromEntries(names.map((n) => [n, n === 'You' ? this.state.me : this.names.includes(n) ? { id: n, name: n } : null]));
    }
    const found = await Promise.all(names.map(async (n) => (n === 'You' ? this.state.me : NOBODY.test(n) ? null : samePerson(n, await this.people(n)))));
    return Object.fromEntries(names.map((n, i) => [n, found[i]]));
  }
  private async look<T>(ask: (jira: Jira, site: string) => Promise<T[]>): Promise<T[]> {
    if (!this.jira || !this.state.site) return [];
    try {
      const found = await ask(this.jira, this.state.site.id);
      if (this.state.error) {
        this.state.error = null;
        this.o.changed();
      }
      return found;
    } catch (e) {
      this.failed(e);
      this.o.changed();
      return [];
    }
  }

  /** Makes the approved tickets, one after the other. Each is written down before it is sent, so that not even a crash can make it twice. */
  async create(meeting: Meeting, order: Order): Promise<void> {
    if (this.state.via) return this.ask(meeting, order);
    const { site, project, type, sprint } = this.state;
    const { jira } = this;
    if (!jira || !site || !project || !type || this.state.reading || this.state.sending.length) return;
    const { dir } = meeting;
    const tasks = meeting.minutes.tasks;
    const problem = (task: number, why: string) => {
      if (this.shown === dir) this.state.problems[task] = why;
    };
    this.state.problems = {};
    this.state.error = null;
    try {
      const before = ticketsOf(tasks, readTickets(dir), meeting.minutes.discarded);
      const drafts = order.drafts.filter((d, i, all) => tasks[d.task] && !before[d.task]?.key && all.findIndex((x) => x.task === d.task) === i);
      this.state.sending = drafts.map((d) => d.task);
      this.o.changed();
      await jira.allowed();
      for (const d of drafts) {
        await this.createOne(jira, meeting, d, before[d.task], order.quote, { site, project: project.key, type, sprint }, problem);
        this.state.sending = this.state.sending.filter((t) => t !== d.task);
        this.o.changed();
      }
    } catch (e) {
      this.failed(e);
    }
    this.state.sending = [];
    this.o.changed();
  }

  /** Has the agent make the approved tickets, all in one go. They are written down before that too. */
  private async ask(meeting: Meeting, order: Order): Promise<void> {
    const { project, type } = this.state;
    const { helper } = this;
    if (!helper || !project || !type || this.state.sending.length) return;
    const { dir, minutes, lines } = meeting;
    this.state.problems = {};
    this.state.error = null;
    try {
      const prior = readTickets(dir);
      const before = ticketsOf(minutes.tasks, prior, minutes.discarded);
      const drafts = order.drafts.map((d) => ({ ...d, title: clean(d.title).slice(0, 255) })).filter((d, i, all) => d.title && minutes.tasks[d.task] && !before[d.task]?.key && all.findIndex((x) => x.task === d.task) === i);
      if (!drafts.length) return;
      this.state.sending = drafts.map((d) => d.task);
      this.o.changed();
      const again = drafts.map((d) => before[d.task]);
      const others = prior.filter((t) => !again.some((b) => b && b.text === t.text && b.line === t.line));
      const marks = drafts.map((d): Ticket => ({ key: null, url: null, text: minutes.tasks[d.task].text, line: minutes.tasks[d.task].line, at: new Date().toISOString() }));
      this.note(dir, [...others, ...marks]);
      const made = await helper.by.make(helper.server, drafts.map((d) => ({ title: d.title, text: description(minutes.tasks[d.task], lines, meeting, null, order.quote), assignee: d.assignee, due: d.due })), project.key, type);
      this.note(dir, [...others, ...made.flatMap((m, i): Ticket[] => (m.key ? [{ ...marks[i], key: m.key, url: m.url }] : m.unsure ? [marks[i]] : again[i] ? [again[i]!] : []))]);
      made.forEach((m, i) => {
        this.log(`through ${helper.by.name}: ${m.key ? 'made' : m.unsure ? 'unsure' : 'refused'}`);
        const why = m.unsure ? `${m.problem ? `${m.problem} ` : ''}The ticket may be there all the same: look in Jira before you send it again.` : m.problem;
        if (why && this.shown === dir) this.state.problems[drafts[i].task] = why;
      });
    } catch (e) {
      this.failed(e);
    }
    this.state.sending = [];
    this.o.changed();
  }

  private async createOne(jira: Jira, meeting: Meeting, d: Draft, before: Ticket | null, quote: boolean, to: { site: Site; project: string; type: string; sprint: Sprint | null }, problem: (task: number, why: string) => void): Promise<void> {
    const task = meeting.minutes.tasks[d.task];
    const title = clean(d.title).slice(0, 255);
    if (!title) return problem(d.task, 'A ticket needs a title.');
    const mark: Ticket = { key: null, url: null, text: task.text, line: task.line, at: new Date().toISOString() };
    const prior = readTickets(meeting.dir);
    const others = prior.filter((t) => t.key !== null || t.line !== before?.line || t.text !== before.text);
    this.note(meeting.dir, [...others, mark]);
    const ask = { site: to.site.id, project: to.project, type: to.type, title, text: description(task, meeting.lines, meeting, this.state.me?.name ?? null, quote), assignee: d.assignee, due: d.due };
    let key: string;
    try {
      key = await jira.create(ask).catch((e: unknown) => {
        // the project's form has no such field, so the day goes into the text
        if (e instanceof Refused && ask.due && /duedate|due date/i.test(e.message)) return jira.create({ ...ask, due: null, text: `Due: ${ask.due}\n\n${ask.text}` });
        throw e;
      });
    } catch (e) {
      this.log(`create: ${e instanceof Unsure ? 'unsure' : 'refused'}: ${said(e)}`);
      if (e instanceof Unsure) return problem(d.task, `${said(e)} The ticket may be there all the same: look in Jira before you send it again.`);
      this.note(meeting.dir, prior);
      if (e instanceof SignedOut) throw e;
      return problem(d.task, `${said(e)}${/required/i.test(said(e)) ? ' Choose another kind of ticket, or make this one in Jira.' : ''}`);
    }
    this.note(meeting.dir, [...others, { ...mark, key, url: `${to.site.url}/browse/${key}` }]);
    if (!to.sprint) return;
    try {
      await jira.plan(to.site.id, key, to.sprint.id).catch((e: unknown) => {
        if (e instanceof Unsure) return jira.plan(to.site.id, key, to.sprint!.id);
        throw e;
      });
    } catch (e) {
      this.log(`sprint: ${said(e)}`);
      problem(d.task, `${key} is made, but not in ${to.sprint.name}: ${said(e)} Move it there in Jira.`);
      if (e instanceof SignedOut) throw e;
    }
  }

  private note(dir: string, tickets: Ticket[]): void {
    this.known = { dir, tickets };
    writeFileSync(`${file(dir)}.tmp`, JSON.stringify(tickets, null, 2));
    renameSync(`${file(dir)}.tmp`, file(dir));
  }

  private connect(): Jira {
    return new Jira(new Mcp(this.o.fetch, this.o.server, (old) => this.key(old)));
  }

  private async key(old?: string): Promise<string> {
    if (!this.keys) throw new SignedOut('Sign in to Jira first.');
    if (old ? this.keys.access !== old : Date.now() < this.keys.expiresAt - EARLY_MS) return this.keys.access;
    // one at a time: a refresh key works only once
    const turn = this.turn;
    this.renewing ??= renew(this.o.fetch, this.keys)
      .then((keys) => {
        if (turn === this.turn) this.keep(keys);
        return keys;
      })
      .finally(() => (this.renewing = undefined));
    return (await this.renewing).access;
  }

  private keep(keys: Keys): void {
    this.keys = keys;
    const locked = this.o.safe.lock(JSON.stringify(keys));
    this.state.kept = !!locked;
    if (locked) this.saved.keys = locked;
    else delete this.saved.keys;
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

  private failed(e: unknown): void {
    this.log(said(e));
    if (e instanceof SignedOut) return this.signOut(e.message);
    this.state.error = said(e);
  }

  /** what went wrong, for people who ask for help. Never a key, a name or a title of a ticket */
  private log(what: string): void {
    try {
      appendFileSync(path.join(this.o.data, 'jira.log'), `${new Date().toISOString()} ${what}\n`);
    } catch {
      /* never worth failing for */
    }
  }
}

const said = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  return /net::|fetch failed|ENOTFOUND|ECONN|aborted due to timeout/.test(m) ? 'Atlassian could not be reached. Check your connection, or ask IT to allow mcp.atlassian.com and auth.atlassian.com.' : m;
};

const file = (dir: string) => path.join(dir, 'tickets.json');
/** Throws if the list is there but can't be read, because without it a ticket could be made twice. */
function readTickets(dir: string): Ticket[] {
  let text: string;
  try {
    text = readFileSync(file(dir), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const x: unknown = JSON.parse(text);
  if (!Array.isArray(x)) throw new Error(`${file(dir)} is damaged.`);
  return x.filter(isTicket);
}
function readable(dir: string): Ticket[] {
  try {
    return readTickets(dir);
  } catch {
    return [];
  }
}
