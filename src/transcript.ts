// From what was heard on each track and what the call window showed, to lines with names. Never a guess: a line
// nobody could be named for keeps speaker null and is shown as "Other side".

import { nameFor, onlyOther, type CallSample } from './names/attribute';
import { join } from './engine/trackText';
import type { Heard, Line, Word } from './types';

/** a change of speaker shorter than this is a cough or a late mark, not a turn */
const MIN_TURN_MS = 700;

type Turn = { speaker: string | null; words: Word[]; startMs: number; endMs: number };

/** Two people can talk with no pause between them: a stretch from the other side is cut where the marked speaker changes. */
export function linesOf(h: Heard, samples: CallSample[], myNames: string[]): Line[] {
  if (h.track === 'me') return [{ track: 'me', startMs: h.startMs, endMs: h.endMs, speaker: null, text: join(h.words) }];
  const opts = { myNames };
  const turns: Turn[] = [];
  h.words.forEach((w, i) => {
    const endMs = Math.max(w.ms + 1, Math.min(h.words[i + 1]?.ms ?? h.endMs, w.ms + 1500));
    const speaker = nameFor({ startMs: w.ms, endMs }, samples, opts);
    const last = turns.at(-1);
    if (last && last.speaker === speaker) {
      last.words.push(w);
      last.endMs = endMs;
    } else turns.push({ speaker, words: [w], startMs: w.ms, endMs });
  });
  const settled = settle(turns);
  if (settled.length === 1) settled[0].speaker ??= nameFor(h, samples, opts);
  return settled.map((t, i) => ({ track: 'them', startMs: t.startMs, endMs: i === settled.length - 1 ? h.endMs : t.endMs, speaker: t.speaker, text: join(t.words) }));
}

/** Short turns and moments with nobody marked join the turn beside them; two different people never merge otherwise. */
function settle(turns: Turn[]): Turn[] {
  const all = turns.map((t) => ({ ...t, words: [...t.words] }));
  const merge = (i: number, j: number) => {
    const [a, b] = i < j ? [all[i], all[j]] : [all[j], all[i]];
    const speaker = all[j].speaker;
    all.splice(Math.min(i, j), 2, { speaker, words: [...a.words, ...b.words], startMs: a.startMs, endMs: b.endMs });
  };
  for (;;) {
    const same = all.findIndex((t, i) => i > 0 && t.speaker === all[i - 1].speaker);
    if (same > 0) {
      merge(same, same - 1);
      continue;
    }
    if (all.length < 2) return all;
    const short = all.findIndex((t) => t.endMs - t.startMs < MIN_TURN_MS || (t.speaker === null && t.endMs - t.startMs < 2 * MIN_TURN_MS));
    if (short < 0) return all;
    const before = all[short - 1];
    const after = all[short + 1];
    // the marks come late, so an unmarked start belongs to whoever is marked next
    const into = !before ? short + 1 : !after ? short - 1 : before.speaker === null ? short + 1 : after.speaker === null ? short - 1 : all[short].speaker === null ? short - 1 : before.endMs - before.startMs >= after.endMs - after.startMs ? short - 1 : short + 1;
    merge(short, into);
  }
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);

/** A line on the microphone that is the other side coming out of the speakers: most of its words were just said there. */
export function isEcho(me: Heard, them: readonly Heard[]): boolean {
  const mine = plain(join(me.words));
  if (mine.length < 3) return false;
  const near = them.flatMap((h) => h.words.filter((w) => w.ms > me.startMs - 2500 && w.ms < me.endMs + 1500));
  const theirs = new Set(plain(join(near)));
  return mine.filter((w) => theirs.has(w)).length / mine.length >= 0.75;
}

/** The whole transcript, in the order things were said. After the call (`done`), a call that only ever had one other person is theirs throughout. */
export function transcript(heard: readonly Heard[], samples: CallSample[], myNames: string[], done = false): Line[] {
  const them = heard.filter((h) => h.track === 'them');
  const lines = heard.filter((h) => h.track === 'them' || !isEcho(h, them)).flatMap((h) => linesOf(h, samples, myNames));
  const one = done ? onlyOther(samples, { myNames }) : null;
  if (one) for (const l of lines) if (l.track === 'them') l.speaker ??= one;
  return lines.filter((l) => l.text).sort((a, b) => a.startMs - b.startMs);
}

export const speakerLabel = (l: Line): string => (l.track === 'me' ? 'You' : (l.speaker ?? 'Other side'));

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

export function markdown(title: string, lines: readonly Line[]): string {
  return `# ${title}\n\n${lines.map((l) => `**${speakerLabel(l)}** (${clock(l.startMs)}): ${l.text}`).join('\n\n')}\n`;
}
