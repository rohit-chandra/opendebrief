// When a call begins and when it is over, from which apps have the microphone, what the call app's window shows, and how loud
// both sides are. No clock, no processes: src/main/calls.ts feeds it, and the tests do.
//
// The two mistakes don't weigh the same. Stopping in the middle of a call loses words, so there must be two signs that a call
// is over: its window is gone, and its app has let go of the microphone or nobody has been heard for a while.

import { CALL_APPS } from '../names/tracker';
import type { View } from '../names/inCall';

export interface Call {
  id: number;
  /** the call app's id, as in CALL_APPS */
  app: string;
  /** its window was read. Otherwise it is known only by an app that has the microphone */
  seen: boolean;
  /** set once it is over: why, for the log */
  over: string | null;
}

/** the call page is gone and the microphone is free: a short drop, or a reload of the page, is not the end */
const GONE_MS = 5_000;
/** the window can't be seen (another tab in front, or minimised), and the microphone is free */
const QUIET_TAB_MS = 20_000;
const QUIET_HIDDEN_MS = 60_000;
/** Teams can keep the microphone after a call. Then it is over when nobody has been heard for this long */
const QUIET_HELD_MS = 60_000;
/** a call app whose window can't be read has the microphone for this long: long enough for a sound test to end */
const BLIND_MS = 5_000;
/** Zoom on Linux can title its window with the meeting's topic, which its reader doesn't know: see call.rs */
const BLIND_ZOOM_MS = 20_000;
/** a reading older than this says nothing: the reader is stuck, or was stopped */
const STALE_MS = 15_000;
/** louder than a quiet room, on the recorder's scale from 0 to 1 */
const LOUD = 0.03;

const kind = (id: string) => CALL_APPS[id]?.kind;

export class Follow {
  call: Call | null = null;
  private ids = 0;
  /** the call apps on the microphone, and since when */
  private mic = new Map<string, number>();
  private micFree = 0;
  private view: View = 'unknown';
  private viewApp: string | null = null;
  private viewSince = 0;
  private readAt = -Infinity;
  private watched: readonly string[] = [];
  /** apps that kept the microphone after a call that was seen to end: it doesn't mean another call */
  private readonly kept = new Set<string>();
  /** when each side was last heard; null while nothing is recorded, and so nothing is known */
  private heard: { me: number; them: number } | null = null;

  /** the call apps that have the microphone now, call apps before browsers */
  get onMic(): string[] {
    return [...this.mic.keys()].sort((a, b) => Number(kind(a) === 'meet') - Number(kind(b) === 'meet'));
  }

  microphone(ids: readonly string[], now: number): void {
    const known = ids.filter((id) => CALL_APPS[id]);
    const had = this.call && this.mic.has(this.call.app);
    this.mic = new Map(known.map((id) => [id, this.mic.get(id) ?? now]));
    for (const id of this.kept) if (!this.mic.has(id)) this.kept.delete(id);
    if (had && !this.mic.has(this.call!.app)) this.micFree = now;
  }

  /** watched: the apps whose windows were looked at. app: the one the reading is about, if it found one */
  reading(view: View, app: string | null, watched: readonly string[], now: number): void {
    this.watched = watched;
    this.readAt = now;
    if (view === this.view && app === this.viewApp) return;
    this.view = view;
    this.viewApp = app;
    this.viewSince = now;
  }

  level(me: number, them: number, now: number): void {
    this.heard ??= { me: now, them: now };
    if (me > LOUD) this.heard.me = now;
    if (them > LOUD) this.heard.them = now;
  }

  /** nothing is recorded any more */
  silent(): void {
    this.heard = null;
  }

  tick(now: number): void {
    if (this.call) {
      const why = this.over(now);
      if (!why) return;
      this.call.over = why;
      if (this.mic.has(this.call.app)) this.kept.add(this.call.app);
      this.call = null;
    }
    const app = this.begun(now);
    if (!app) return;
    this.call = { id: ++this.ids, app: app.id, seen: app.seen, over: null };
    this.micFree = now;
  }

  private begun(now: number): { id: string; seen: boolean } | null {
    const fresh = now - this.readAt < STALE_MS;
    if (fresh && this.view === 'call' && this.viewApp && this.mic.has(this.viewApp)) return { id: this.viewApp, seen: true };
    // Not every window can be read. Only the call apps themselves go by the microphone alone: a browser has it for many things
    for (const [id, since] of this.mic) {
      if (kind(id) === 'meet' || this.kept.has(id) || !fresh || !this.watched.includes(id)) continue;
      const blind = this.view === 'unknown' || this.view === 'closed';
      if (blind && now - Math.max(since, this.viewSince) >= BLIND_MS) return { id, seen: false };
      if (kind(id) === 'zoom' && this.view === 'none' && now - since >= BLIND_ZOOM_MS) return { id, seen: false };
    }
    return null;
  }

  private over(now: number): string | null {
    const call = this.call!;
    const free = this.mic.has(call.app) ? 0 : now - this.micFree;
    // a reading about other apps, or an old one, says nothing about this call
    const known = now - this.readAt < STALE_MS && (this.viewApp === call.app || (this.viewApp === null && this.watched.includes(call.app)));
    const view = known ? this.view : 'unknown';
    if (view === 'call' || view === 'maybe') {
      if (view === 'call') call.seen = true;
      return null;
    }
    const quiet = (side: 'me' | 'them') => (this.heard ? now - this.heard[side] : null);
    const them = quiet('them');
    if (!call.seen) return free >= GONE_MS && (them === null || them >= QUIET_TAB_MS) ? `${call.app} let go of the microphone` : null;

    const gone = now - this.viewSince;
    // a browser with no call window may only have another tab in front; a call app has no tabs
    const shut = view === 'left' || view === 'closed' || (view === 'none' && kind(call.app) !== 'meet');
    if (shut) {
      if (Math.min(free, gone) >= GONE_MS) return `the call is gone from the window (${view})`;
      return gone >= QUIET_HELD_MS && Math.min(quiet('me') ?? gone, them ?? gone) >= QUIET_HELD_MS ? `the call is gone from the window (${view}), and nobody is heard` : null;
    }
    // while the app has the microphone, a call that is out of sight goes on, however quiet it is
    if (!free) return null;
    const wait = view === 'none' ? QUIET_TAB_MS : QUIET_HIDDEN_MS;
    // a call that isn't recorded is only waited out, so that one the user turned down isn't taken for a new one
    if (them === null) return view === 'none' && free >= QUIET_HIDDEN_MS ? `${call.app} let go of the microphone` : null;
    return free >= wait && them >= wait ? `${call.app} let go of the microphone, and the call is quiet` : null;
  }
}
