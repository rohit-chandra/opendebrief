import { fork, type ChildProcess } from 'node:child_process';
import type { FromEngine, FromVoices, ToEngine, ToVoices } from '../types';

/** One recording's place at a model */
export interface User<From> {
  message(m: From): void;
  /** the process ended before this recording was done */
  exit(): void;
}
/** a model that owes an answer and says nothing for this long is stuck. A slow one still tells how far it is */
const STUCK_SEC = 120;

/**
 * A model's own process. It takes a few seconds to load; what is sent meanwhile waits and is worked off afterwards.
 * It answers in the order it was asked, so a recording can begin while the one before is still being written down.
 */
export class ModelProcess<To extends { t: string }, From extends { t: string; message?: string }> {
  private child?: ChildProcess;
  private ready?: Promise<void>;
  /** what it is sent before it may begin to load */
  private held?: To[];
  /** the recordings it works for: the messages belong to the first, until it has 'ended' */
  private users: User<From>[] = [];
  private readonly ended = new Map<User<From>, () => void>();
  private watch?: NodeJS.Timeout;
  private quietSec = 0;
  private retired = false;

  constructor(
    private readonly script: string,
    private readonly first: To,
  ) {}

  /** after: it loads once this is over, well or not */
  load(after?: Promise<unknown>): Promise<void> {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const child = fork(this.script, [], { serialization: 'advanced', stdio: 'ignore' });
      this.child = child;
      let loaded = false;
      child.on('message', (m: From) => {
        this.quietSec = 0;
        if (m.t === 'loaded') {
          loaded = true;
          return resolve();
        }
        this.users[0]?.message(m);
        if (m.t === 'ended') this.leave(this.users[0]);
        else if (m.t === 'error' && !loaded) {
          // without its model it is of no use; the next recording tries again
          reject(new Error(m.message));
          child.kill();
        }
      });
      const gone = (e: Error) => {
        reject(e);
        if (this.child !== child) return;
        this.child = undefined;
        this.held = undefined;
        this.ready = undefined;
        for (const u of [...this.users]) {
          u.exit();
          this.leave(u);
        }
      };
      child.on('error', gone);
      child.on('exit', (code) => gone(new Error(`It stopped (code ${code}).`)));
      if (!after) return this.send(this.first);
      this.held = [this.first];
      const begin = () => {
        // a process that ended meanwhile has nothing to begin
        if (this.child !== child) return;
        const held = this.held ?? [];
        this.held = undefined;
        for (const m of held) this.send(m);
      };
      after.then(begin, begin);
    });
    return this.ready;
  }

  /** From here on, what is sent belongs to this recording, and so does what comes back once the ones before it are done. */
  use(u: User<From>): void {
    this.users.push(u);
    if (!this.child)
      queueMicrotask(() => {
        u.exit();
        this.leave(u);
      });
  }

  send(m: To): void {
    if (this.held) this.held.push(m);
    else if (this.child?.connected) this.child.send(m, () => {});
  }

  /** The recording is over (`last` says so to the model). Resolves when all of it has been worked off, however long that takes. */
  end(u: User<From>, last: To): Promise<void> {
    if (!this.users.includes(u)) return Promise.resolve();
    this.send(last);
    // counted in ticks, because a computer that was asleep has a clock that jumps
    this.watch ??= setInterval(() => {
      if (++this.quietSec > STUCK_SEC) this.child?.kill('SIGKILL');
    }, 1000);
    return new Promise((resolve) => this.ended.set(u, resolve));
  }

  private leave(u: User<From> | undefined): void {
    if (!u) return;
    this.users = this.users.filter((x) => x !== u);
    this.ended.get(u)?.();
    this.ended.delete(u);
    if (!this.ended.size) {
      clearInterval(this.watch);
      this.watch = undefined;
      this.quietSec = 0;
    }
    if (this.retired && !this.users.length) this.close();
  }

  /** Ends the process, which gives its memory back, as soon as no recording needs it. */
  retire(): void {
    this.retired = true;
    if (!this.users.length) this.close();
  }

  close(): void {
    if (this.child?.connected) this.child.disconnect();
  }
}

export type Engine = ModelProcess<ToEngine, FromEngine>;
export type VoicesProcess = ModelProcess<ToVoices, FromVoices>;
