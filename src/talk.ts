// How much each person spoke. It is counted from the lines each time it is shown and saved nowhere, so a corrected name
// is right here at once, and recordings made before this existed have it too.

import { speakerLabel } from './transcript';
import type { Line } from './types';

export interface Talk {
  who: string;
  ms: number;
  /** of everybody's talking together, 0 to 1 */
  share: number;
  /** when they spoke, and the places of those lines in the transcript */
  spans: { from: number; to: number; line: number }[];
}

/** Who spoke for how long, the longest first. When two people talk at once, it counts for both. */
export function talkTime(lines: readonly Line[]): Talk[] {
  const people = new Map<string, Talk>();
  /** up to when each person's talking is counted: lines of one person can overlap, and that time counts once */
  const counted = new Map<string, number>();
  const inOrder = lines.map((l, line) => ({ who: speakerLabel(l), from: l.startMs, to: Math.max(l.startMs, l.endMs), line })).sort((a, b) => a.from - b.from);
  for (const { who, ...span } of inOrder) {
    const t = people.get(who) ?? { who, ms: 0, share: 0, spans: [] };
    people.set(who, t);
    const until = counted.get(who) ?? 0;
    t.ms += Math.max(0, span.to - Math.max(span.from, until));
    counted.set(who, Math.max(until, span.to));
    t.spans.push(span);
  }
  const all = [...people.values()].sort((a, b) => b.ms - a.ms);
  const total = all.reduce((ms, t) => ms + t.ms, 0);
  for (const t of all) t.share = total ? t.ms / total : 0;
  return all;
}

export const percent = (share: number): string => (share > 0 && share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);

/** "45 s", "3 min 12 s", and without the seconds from ten minutes on: "24 min", "1 h 4 min" */
export function spoken(ms: number): string {
  const s = Math.max(ms > 0 ? 1 : 0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}
