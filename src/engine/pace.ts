// Whether the live text falls so far behind that this model is too slow for this computer.

/** text that comes this late is no longer live */
const LATE_MS = 8000;
/** and is given up on after this much, even if it gains a little */
const FAR_MS = 30_000;
/** how long it is watched before that is decided: a busy moment passes */
const WATCH_MS = 10_000;
/** meeting time worked off in a second of real time. Below this, being late would last for most of the call */
const GAINING = 1.25;

export class Pace {
  private from?: { nowMs: number; atMs: number };

  /** lateMs: how long the sound waited before it was worked off. atMs: its meeting time. True when the model is too slow. */
  tooSlow(nowMs: number, lateMs: number, atMs: number): boolean {
    if (lateMs < LATE_MS) {
      this.from = undefined;
      return false;
    }
    this.from ??= { nowMs, atMs };
    const watched = nowMs - this.from.nowMs;
    if (watched < WATCH_MS) return false;
    const speed = (atMs - this.from.atMs) / watched;
    this.from = { nowMs, atMs };
    return speed < GAINING || lateMs > FAR_MS;
  }

  reset(): void {
    this.from = undefined;
  }
}
