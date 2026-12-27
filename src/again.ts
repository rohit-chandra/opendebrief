// Two transcripts of the same sound: which line of one is which line of the other. No files in here.

import type { Line } from './types';

const together = (a: Line, b: Line) => (a.track === b.track ? Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs)) : 0);

/** The line of `to` that was said when line `i` of `from` was: the one with most of it, or else the closest. null when there is none. */
export function sameLine(from: readonly Line[], i: number, to: readonly Line[]): number | null {
  const l = from[i];
  if (!l || !to.length) return null;
  let best = 0;
  let score = -Infinity;
  to.forEach((x, k) => {
    const s = together(l, x) || -Math.abs(x.startMs - l.startMs) - (x.track === l.track ? 0 : 60_000);
    if (s > score) [best, score] = [k, s];
  });
  return best;
}

/** nearly always the same name for a voice */
const SURE = 0.8;

/**
 * The names of the old transcript on the lines of the new one. Many of them were put right by the user, so they win over what is
 * found now. A voice that has the same name nearly everywhere keeps it where the old transcript had nothing.
 */
export function withNames(old: readonly Line[], now: readonly Line[]): Line[] {
  const byVoice = new Map<number, Map<string, number>>();
  const read = now.map((l) => {
    const time = new Map<string | null, number>();
    for (const o of old) {
      const ms = together(l, o);
      if (ms) time.set(o.speaker, (time.get(o.speaker) ?? 0) + ms);
    }
    const all = [...time.values()].reduce((a, b) => a + b, 0);
    const [speaker, ms] = [...time].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    const name = speaker !== null && ms > all / 2 ? speaker : l.speaker;
    if (l.voice && all) {
      const of = byVoice.get(l.voice) ?? new Map<string, number>();
      byVoice.set(l.voice, of.set(name ?? '', (of.get(name ?? '') ?? 0) + ms));
    }
    return { line: { ...l, speaker: name }, known: all > 0 };
  });
  return read.map(({ line, known }) => {
    if (known || line.speaker !== null || !line.voice) return line;
    const of = byVoice.get(line.voice);
    if (!of) return line;
    const [name, ms] = [...of].sort((a, b) => b[1] - a[1])[0];
    return name && ms >= SURE * [...of.values()].reduce((a, b) => a + b, 0) ? { ...line, speaker: name } : line;
  });
}
