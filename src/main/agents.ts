// Finds the coding agents on this computer and runs them without their window: src/agents/agents.ts says how each one is asked. They
// use the user's own sign-in and model, so OpenDebrief has no key and no address of its own here.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { accessSync, constants, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import * as path from 'node:path';
import { AGENT, AGENTS, forCmd, jiraServer, RECIPES, safeForCmd, type Agent, type Said, type Server } from '../agents/agents';
import { agentPrompt, minutesOf, partsNotes, readMade, readPart, ticketsPrompt, wholeMeetingPrompt, type Made, type Part, type TicketAsk } from '../agents/ask';
import { parts, type Meeting } from '../minutes/minutes';
import type { Style } from '../minutes/styles';
import type { FromWriter } from '../minutes/writer';

const windows = process.platform === 'win32';
/** a large model needs a minute or two for an hour of talk; an agent that waits for something nobody sees never ends */
const ANSWER_MS = 10 * 60_000;
const LIST_MS = 60_000;
const SHELL_MS = 10_000;

type Env = Record<string, string | undefined>;
export interface AgentsState {
  /** those on this computer, in the order they are offered. null: still looking */
  found: Agent[] | null;
  /** what the user typed for an agent that isn't in the list */
  command: string;
}

/** A Mac or Linux app started from the desktop doesn't know what the user's terminal knows: where programs are, and keys in the shell's settings. */
function shellEnv(): Promise<Env> {
  const { SHELL } = process.env;
  if (windows || !SHELL) return Promise.resolve({});
  return new Promise((done) => {
    const child = execFile(SHELL, ['-ilc', "printf '\\0OD\\0'; env -0; printf '\\0OD\\0'"], { timeout: SHELL_MS, maxBuffer: 4e6, env: { ...process.env, DISABLE_AUTO_UPDATE: 'true' } }, (_e, out) => {
      const all = out.split('\0OD\0')[1] ?? '';
      done(Object.fromEntries(all.split('\0').flatMap((l) => (l.includes('=') ? [[l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]] : []))));
    });
    child.stdin?.end();
  });
}

/** where installers put these programs, also when the terminal's own list was changed after the app started */
function places(env: Env): string[] {
  const home = homedir();
  const extra = windows
    ? [env.APPDATA && path.join(env.APPDATA, 'npm'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'OpenCode'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'), path.join(home, 'scoop', 'shims')]
    : ['/opt/homebrew/bin', '/usr/local/bin'];
  const PATH = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  return [process.env.OPENDEBRIEF_AGENTS, ...PATH.split(path.delimiter), ...extra, path.join(home, '.local', 'bin'), path.join(home, '.opencode', 'bin'), path.join(home, '.bun', 'bin')].filter((d): d is string => !!d && path.isAbsolute(d));
}
export function findProgram(names: readonly string[], dirs: readonly string[], endings: readonly string[]): string | null {
  for (const name of names)
    for (const dir of dirs)
      for (const ending of endings) {
        const file = path.join(dir, name + ending);
        try {
          accessSync(file, constants.X_OK);
          if (statSync(file).isFile()) return file;
        } catch {
          /* not here */
        }
      }
  return null;
}

interface Ran {
  out: string;
  err: string;
  code: number | null;
}
export interface Running {
  kill(): void;
  done: Promise<Ran>;
}

function end(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  // the program is often a script that has started the real one
  if (windows) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* it is over already */
    }
}

/** command: a program with its arguments, or a line for the system's shell */
function run(command: string | [file: string, args: string[]], o: { cwd: string; env: Env; stdin?: string; ms: number }): Running {
  const base = { cwd: o.cwd, env: o.env as NodeJS.ProcessEnv, windowsHide: true, detached: !windows };
  let child: ChildProcess;
  if (typeof command === 'string') child = spawn(command, { ...base, shell: true });
  else {
    const [file, args] = command;
    const script = windows && /\.(cmd|bat)$/i.test(file);
    if (script && ![file, ...args].every(safeForCmd)) throw new Error('This way of installing it on Windows does not take what OpenDebrief has to send. Install it with its own installer.');
    child = script ? spawn([`"${file}"`, ...args.map(forCmd)].join(' '), { ...base, shell: true }) : spawn(file, args, base);
  }
  let late: NodeJS.Timeout;
  const done = new Promise<Ran>((ok, no) => {
    let out = '';
    let err = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-20_000)));
    child.on('error', no);
    child.on('close', (code) => ok({ out, err, code }));
    late = setTimeout(() => {
      end(child);
      no(new Error('It took too long.'));
    }, o.ms);
    // one that ends before it has read everything says why itself
    child.stdin!.on('error', () => {});
    child.stdin!.end(o.stdin ?? '');
  }).finally(() => clearTimeout(late));
  return { kill: () => end(child), done };
}

export class Agents {
  readonly state: AgentsState;
  private readonly files = new Map<Agent, string>();
  private env: Env = {};
  private looking?: Promise<void>;

  constructor(private readonly o: { data: string; command: string; changed(): void }) {
    this.state = { found: null, command: o.command };
  }

  /** which are here. again: one may have been installed since */
  look(again = false): Promise<void> {
    if (again && this.state.found) this.looking = undefined;
    return (this.looking ??= this.find());
  }
  private async find(): Promise<void> {
    const env: Env = { ...process.env, ...(await shellEnv()) };
    // these are about this app's own process
    for (const k of Object.keys(env)) if (/^(ELECTRON_|OPENDEBRIEF_|NODE_OPTIONS$)/.test(k)) delete env[k];
    this.env = env;
    const dirs = places(env);
    for (const id of AGENTS) {
      const file = findProgram(RECIPES[id].programs, dirs, windows ? ['.exe', '.cmd', '.bat'] : ['']);
      if (file) this.files.set(id, file);
      else this.files.delete(id);
    }
    this.state.found = AGENTS.filter((a) => this.files.has(a));
    this.o.changed();
  }

  setCommand(command: string): void {
    this.state.command = command;
  }

  /** a folder for one question, so that the agent finds no project and no notes of the user there */
  private folder(): string {
    const all = path.join(this.o.data, 'agents');
    mkdirSync(all, { recursive: true });
    return mkdtempSync(path.join(all, 'ask-'));
  }

  private command(id: Agent, args: string[], folder: string): string | [string, string[]] {
    if (id === 'custom') {
      if (!this.state.command) throw new Error('No command was given.');
      return this.state.command.replaceAll('{file}', `"${path.join(folder, 'prompt.txt')}"`);
    }
    const file = this.files.get(id);
    if (!file) throw new Error(`${AGENT[id]} was not found on this computer. Install it, or choose another way in Settings.`);
    return [file, args];
  }

  /** its MCP servers. Throws when it can't say */
  private async servers(id: Agent): Promise<Server[]> {
    const { servers } = RECIPES[id];
    if (!servers) return [];
    const folder = this.folder();
    try {
      const { out, err } = await run(this.command(id, servers.args, folder), { cwd: folder, env: { ...this.env, ...servers.env }, ms: LIST_MS }).done;
      // Gemini writes its list where errors go
      return servers.read(out.trim() ? out : err);
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  /** the name of its own Jira connection, or null */
  async jira(id: Agent): Promise<string | null> {
    await this.look();
    return jiraServer(await this.servers(id).catch(() => []));
  }

  /** started: gets what ends it */
  async ask(id: Agent, prompt: string, started: (kill: () => void) => void, jira?: string): Promise<Said> {
    await this.look();
    const recipe = RECIPES[id];
    const folder = this.folder();
    try {
      const servers = recipe.shuts
        ? await this.servers(id).then(
            (all) => all.map((s) => s.name),
            () => {
              throw new Error('Its MCP servers could not be read, so they could not be kept away from the transcript.');
            },
          )
        : [];
      const start = recipe.start({ prompt, folder, jira, servers });
      for (const [name, text] of Object.entries(start.files ?? {})) {
        mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
        writeFileSync(path.join(folder, name), text, { mode: 0o600 });
      }
      const env = { ...this.env, ...start.env };
      const running = run(this.command(id, start.args, folder), { cwd: folder, env, stdin: start.stdin, ms: ANSWER_MS });
      started(running.kill);
      const { out, err, code } = await running.done;
      const said = recipe.read(out, err);
      // what was said stays out of the agent's own history
      if (said.session && recipe.forget) await run(this.command(id, recipe.forget(said.session), folder), { cwd: folder, env: this.env, ms: LIST_MS }).done.catch(() => {});
      if (!said.text.trim() || said.error || (code && said.tools === null)) said.error ??= err.trim().split('\n').at(-1)?.slice(0, 300) || `It stopped (code ${code}).`;
      return said;
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  /** Makes the approved tickets. Those that nobody can tell about are `unsure`. */
  async tickets(id: Agent, server: string, all: readonly TicketAsk[], project: string, type: string): Promise<Made[]> {
    const same = (problem: string, unsure: boolean) => all.map((): Made => ({ key: null, url: null, problem, unsure }));
    let started = false;
    try {
      const said = await this.ask(id, ticketsPrompt(all, project, type), () => (started = true), server);
      const made = readMade(said.text, said.tools, all.length);
      return said.error ? made.map((m) => (m.key ? m : { ...m, problem: wrong(id, said.error!) })) : made;
    } catch (e) {
      return same(wrong(id, (e as Error).message), started);
    }
  }
}

const wrong = (id: Agent, why: string) => `${AGENT[id]}: ${why.replace(/\s+/g, ' ').slice(0, 300)}`;

/** Has an agent write a meeting's minutes. It speaks like the process of the app's own models: see src/minutes/writer.ts. */
export class AgentWriter extends EventEmitter<{ message: [FromWriter]; close: [number | null] }> {
  private over = false;
  private stop?: () => void;

  constructor(
    private readonly agents: Agents,
    private readonly id: Agent,
    meeting: Meeting,
    style: Style,
    only: boolean,
  ) {
    super();
    const began = Date.now();
    void this.write(meeting, style, only)
      .then((done) => this.say({ ...done, ms: Date.now() - began }))
      .catch((e: Error) => this.say({ t: 'error', message: wrong(id, e.message) }))
      .finally(() => this.close(0));
  }

  kill(): void {
    this.stop?.();
    this.close(null);
  }
  private close(code: number | null): void {
    if (this.over) return;
    this.over = true;
    // whoever ends it is not told in the middle of that
    setImmediate(() => this.emit('close', code));
  }
  private say(m: FromWriter): void {
    if (!this.over) this.emit('message', m);
  }

  private async write(m: Meeting, style: Style, only: boolean) {
    const cut = parts(m.lines, RECIPES[this.id].most);
    const of = cut.length + (cut.length > 1 && !only ? 1 : 0);
    const found: Part[] = [];
    for (let i = 0; i < cut.length; i++) {
      this.say({ t: 'part', part: i + 1, of });
      found.push(await this.answer(agentPrompt(m, style, only, cut, i), (text) => readPart(text, m, style, cut, i)));
    }
    if (only) return { t: 'notes' as const, notes: partsNotes(found) };
    if (of > 1) this.say({ t: 'part', part: of, of });
    const whole = cut.length > 1 ? await this.answer(wholeMeetingPrompt(m, found), (text) => text) : null;
    return { t: 'done' as const, minutes: { ...minutesOf(found, style, whole), by: this.id } };
  }

  /** An answer in another form is asked for once more. Everything else that goes wrong would go wrong again. */
  private async answer<T>(prompt: string, read: (text: string) => T): Promise<T> {
    for (let first = true; ; first = false) {
      if (this.over) throw new Error('It was stopped.');
      this.say({ t: 'alive' });
      const { text, error } = await this.agents.ask(this.id, prompt, (kill) => {
        this.stop = kill;
        if (this.over) kill();
      });
      if (error) throw new Error(error);
      try {
        return read(text);
      } catch (e) {
        if (!first) throw e;
      }
    }
  }
}
