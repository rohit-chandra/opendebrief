// How long a download still takes, from how fast it went in the last seconds.

/** older pictures of the download than this are forgotten, in milliseconds, and it says nothing before it has seen this much */
const LOOK_BACK = 20_000;
const ENOUGH = 3_000;

export class Pace {
  private seen: { at: number; bytes: number }[] = [];

  /** `bytes` have arrived now, of `all`. Null while it can't tell. */
  left(bytes: number, all: number, now = Date.now()): string | null {
    // another download
    if (bytes < (this.seen.at(-1)?.bytes ?? 0)) this.seen = [];
    this.seen.push({ at: now, bytes });
    while (this.seen.length > 2 && now - this.seen[1]!.at >= LOOK_BACK) this.seen.shift();
    const from = this.seen[0]!;
    const speed = (bytes - from.bytes) / (now - from.at);
    if (now - from.at < ENOUGH || !(speed > 0)) return null;
    const minutes = (all - bytes) / speed / 60_000;
    if (minutes < 1) return 'less than a minute left';
    if (minutes < 90) return `about ${Math.round(minutes) === 1 ? 'a minute' : `${Math.round(minutes)} minutes`} left`;
    return `about ${Math.round(minutes / 60)} hours left`;
  }
}
