// Starts a recording when the user joins a call, and ends it when the call is over. follow.ts decides when that is; this runs the
// helper that looks, and presses the app's own Start and Stop.
//
// While nobody has a call app on the microphone, all it does is ask the system once a second which apps are recording. A window is
// read only once a call app is.

import { viewOf } from '../names/inCall';
import type { WatchLine } from '../names/tracker';
import { Follow, type Call } from './follow';
import { watchCall, watchMic } from './helpers';

export interface CallsHost {
  phase(): 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  /** app: the call app's id */
  start(app: string): void;
  stop(why: string): void;
}

/** a helper that ended by itself is started again after this long */
const AGAIN_MS = 10_000;

export class Calls {
  private follow = new Follow();
  private timer?: NodeJS.Timeout;
  private mic?: { stop(): void };
  private window?: { ids: string; stop(): void };
  private micAfter = 0;
  private windowAfter = 0;
  /** the call that had its recording, or that the user doesn't want recorded: it never starts another one */
  private done: Call | null = null;
  /** the call in the recording that is running */
  private recorded: Call | null = null;
  /** a recording is running, and its own window reader serves this too */
  private fed = false;

  constructor(
    private readonly exe: string,
    private readonly host: CallsHost,
  ) {}

  get on(): boolean {
    return !!this.timer;
  }

  turn(on: boolean): void {
    if (on === this.on) return;
    if (on) {
      this.timer = setInterval(() => this.tick(), 1000);
      return this.tick();
    }
    clearInterval(this.timer);
    this.timer = undefined;
    this.mic?.stop();
    this.window?.stop();
    this.mic = this.window = undefined;
    this.follow = new Follow();
    this.done = this.recorded = null;
    this.micAfter = this.windowAfter = 0;
  }

  // what a recording passes on, see Session.follow
  reading(l: WatchLine, ids: readonly string[]): void {
    if (!this.on) return;
    this.fed = true;
    this.read(l, ids);
  }
  level(me: number, them: number): void {
    this.follow.level(me, them, Date.now());
  }

  private read(l: WatchLine, ids: readonly string[]): void {
    this.follow.reading(viewOf(l), l.app ?? null, ids, Date.now());
    this.decide();
  }

  private tick(): void {
    const now = Date.now();
    if (!this.mic && now >= this.micAfter) {
      const mic = watchMic(this.exe, {
        apps: (ids) => {
          this.follow.microphone(ids, Date.now());
          this.look();
          this.decide();
        },
        ended: () => {
          if (this.mic === mic) this.mic = undefined;
          this.micAfter = Date.now() + AGAIN_MS;
        },
      });
      this.mic = mic;
    }
    if (this.host.phase() !== 'recording' && this.host.phase() !== 'stopping') {
      this.fed = false;
      this.follow.silent();
    }
    this.look();
    this.decide();
  }

  /** reads the windows of the call apps on the microphone, unless a recording does */
  private look(): void {
    const { call, onMic } = this.follow;
    // a call app can let go of the microphone when the user mutes, so the app of a call that goes on is still looked at
    const ids = this.fed ? [] : [...onMic, ...(call && !onMic.includes(call.app) ? [call.app] : [])];
    const key = ids.join(' ');
    if (key === (this.window?.ids ?? '') || (ids.length && Date.now() < this.windowAfter)) return;
    this.window?.stop();
    this.window = undefined;
    if (!ids.length) return;
    const window = {
      ids: key,
      ...watchCall(this.exe, ids, {
        reading: (l) => this.read(l, ids),
        log: () => {},
        ended: () => {
          if (this.window === window) this.window = undefined;
          this.windowAfter = Date.now() + AGAIN_MS;
        },
      }, 1500),
    };
    this.window = window;
  }

  private decide(): void {
    if (!this.on) return;
    this.follow.tick(Date.now());
    const { call } = this.follow;
    const phase = this.host.phase();
    if (phase === 'recording') {
      // also one that the user started: it ends with the call that was in it
      if (this.recorded?.over) {
        const why = this.recorded.over;
        this.recorded = null;
        return this.host.stop(why);
      }
      if (call) this.recorded = this.done = call;
    } else if (phase === 'idle' || phase === 'stopping') {
      // the next call can begin while the last one is still being written down
      if (phase === 'idle') this.recorded = null;
      if (!call || call === this.done) return;
      // it can be over before the recording has begun
      this.recorded = this.done = call;
      this.host.start(call.app);
    }
  }
}
