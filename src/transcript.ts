// From what was heard on each track and what the call window showed, to lines with names. Never a guess: a line
// nobody could be named for keeps speaker null and is shown by its voice ("Speaker 2"), or as "Other side" without one.

import { namesFor, onlyOther, type CallSample } from './names/attribute';
import { OneName } from './names/oneName';
import { join } from './engine/trackText';
import type { Heard, Line, Word } from './types';
import { VoiceTimeline } from './voices/timeline';

/** a change of speaker shorter than this is a cough or a late mark, not a turn */
const MIN_TURN_MS = 700;
/** the same for a voice, which is known to the word: a short "yes" in between is kept */
const MIN_VOICE_MS = 350;
/** the speech model reports a word about this long after it was said, */
const WORD_LAG_MS = 240;
/** and a word is looked for in the sound this long at most: after it, a pause may follow */
const WORD_MS = 400;
/** a word in which no voice is clear goes with the closest one that has a voice, up to this far away */
const CLOSE_MS = 3000;
/** readings of the call window further from a line than this never change who said it (attribute.ts looks 2.5 minutes each way) */
const NEAR_MS = 160_000;

/** Who said something: someone the call window named, or else a voice (its number in the voice model) */
type Who = { name: string | null; voice: number | null };
type Turn = Who & { words: Word[]; startMs: number; endMs: number };
/** the voice counts only while there is no name */
const same = (a: Who, b: Who) => a.name === b.name && (a.name !== null || a.voice === b.voice);

const wordEnd = (h: Heard, i: number) => Math.max(h.words[i].ms + 1, Math.min(h.words[i + 1]?.ms ?? h.endMs, h.words[i].ms + 1500));

/** the readings near a line, so that a long call costs no more than a short one */
function near(h: Heard, samples: CallSample[]): CallSample[] {
  const from = lowerBound(samples, h.startMs - NEAR_MS);
  return samples.slice(from, lowerBound(samples, h.endMs + NEAR_MS));
}
function lowerBound(samples: CallSample[], ms: number): number {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].ms < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Who the call window marked at each word, and over the whole line. samples: those near the line */
type Marked = { words: (string | null)[]; line: string | null };
function marked(h: Heard, samples: CallSample[], myNames: string[]): Marked {
  return namesFor(h, h.words.map((w, i) => ({ startMs: w.ms, endMs: wordEnd(h, i) })), samples, { myNames });
}

/** Whose voice each word was */
function voicesOf(h: Heard, voices: VoiceTimeline): (number | null)[] {
  let last: number | null = null;
  const clear = h.words.map((w, i) => {
    const v = voices.at(w.ms - WORD_LAG_MS, Math.min(wordEnd(h, i), w.ms + WORD_MS) - WORD_LAG_MS, last);
    last = v ?? last;
    return v;
  });
  return clear.map((v, i) => {
    if (v !== null) return v;
    let best: number | null = null;
    let away = CLOSE_MS;
    clear.forEach((other, j) => {
      const d = Math.abs(h.words[j].ms - h.words[i].ms);
      if (other !== null && d < away) [best, away] = [other, d];
    });
    return best;
  });
}

/** Two people can talk with no pause between them: a stretch from the other side is cut where the speaker changes. */
function turnsOf(h: Heard, names: Marked, voices: (number | null)[], known: Map<number, string>): Turn[] {
  // a mark that comes late or drops out: the same voice in the same line is the same person
  const here = new Map<number, string | null>();
  voices.forEach((v, i) => {
    const name = names.words[i];
    if (v !== null && name) here.set(v, here.has(v) && here.get(v) !== name ? null : name);
  });
  const turns: Turn[] = [];
  h.words.forEach((w, i) => {
    const voice = voices[i];
    const who: Who = { name: names.words[i] ?? (voice === null ? null : (here.get(voice) ?? known.get(voice) ?? null)), voice };
    const last = turns.at(-1);
    if (last && same(last, who)) {
      last.words.push(w);
      last.endMs = wordEnd(h, i);
    } else turns.push({ ...who, words: [w], startMs: w.ms, endMs: wordEnd(h, i) });
  });
  const settled = settle(turns);
  if (settled.length === 1) settled[0].name ??= names.line;
  settled[settled.length - 1].endMs = h.endMs;
  return settled;
}

/** Short turns and moments with nobody known join the turn beside them; two different people never merge otherwise. */
function settle(turns: Turn[]): Turn[] {
  const all = turns.map((t) => ({ ...t, words: [...t.words] }));
  // beside someone the call window named, a voice alone says little
  const named = all.some((t) => t.name !== null);
  const nobody = (w: Who) => w.name === null && (w.voice === null || named);
  const merge = (i: number, j: number) => {
    const [a, b] = i < j ? [all[i], all[j]] : [all[j], all[i]];
    const { name, voice } = all[j];
    all.splice(Math.min(i, j), 2, { name, voice, words: [...a.words, ...b.words], startMs: a.startMs, endMs: b.endMs });
  };
  for (;;) {
    const twin = all.findIndex((t, i) => i > 0 && same(t, all[i - 1]));
    if (twin > 0) {
      merge(twin, twin - 1);
      continue;
    }
    if (all.length < 2) return all;
    const short = all.findIndex((t) => t.endMs - t.startMs < (nobody(t) ? 2 * MIN_TURN_MS : t.name === null ? MIN_VOICE_MS : MIN_TURN_MS));
    if (short < 0) return all;
    const before = all[short - 1];
    const after = all[short + 1];
    // the marks come late, so an unmarked start belongs to whoever is marked next
    const into = !before ? short + 1 : !after ? short - 1 : nobody(before) ? short + 1 : nobody(after) ? short - 1 : nobody(all[short]) ? short - 1 : before.endMs - before.startMs >= after.endMs - after.startMs ? short - 1 : short + 1;
    merge(short, into);
  }
}

/** a voice is a person's when the call window named them for this long while it spoke, and hardly ever anyone else */
const KNOWN_MS = 4000;
const KNOWN_SHARE = 0.8;

/** The names of voices, from the moments the call window named someone: they hold while it is minimised or hidden. */
function knownVoices(all: { h: Heard; names: Marked; voices: (number | null)[] }[]): Map<number, string> {
  const time = new Map<number, Map<string, number>>();
  for (const { h, names, voices } of all)
    voices.forEach((v, i) => {
      const name = names.words[i];
      if (v === null || !name) return;
      const of = time.get(v) ?? new Map<string, number>();
      time.set(v, of.set(name, (of.get(name) ?? 0) + wordEnd(h, i) - h.words[i].ms));
    });
  const known = new Map<number, string>();
  for (const [v, of] of time) {
    const [[name, ms]] = [...of].sort((a, b) => b[1] - a[1]);
    if (ms >= KNOWN_MS && ms >= KNOWN_SHARE * [...of.values()].reduce((a, b) => a + b, 0)) known.set(v, name);
  }
  return known;
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);

/** A line on the microphone that is the other side coming out of the speakers: most of its words were just said there. */
export function isEcho(me: Heard, them: readonly Heard[]): boolean {
  const mine = plain(join(me.words));
  if (mine.length < 3) return false;
  const near = them.filter((h) => h.endMs > me.startMs - 2500 && h.startMs < me.endMs + 1500).flatMap((h) => h.words.filter((w) => w.ms > me.startMs - 2500 && w.ms < me.endMs + 1500));
  const theirs = new Set(plain(join(near)));
  return mine.filter((w) => theirs.has(w)).length / mine.length >= 0.75;
}

/**
 * The transcript of one call. It is made again after every line, because a line's speaker can become known later; what
 * the call window said about a line is kept once it can't change any more.
 */
export class Transcript {
  readonly voices = new VoiceTimeline();
  private readonly heard: Heard[] = [];
  private readonly settled = new WeakMap<Heard, Marked>();
  private known = new Map<number, string>();
  /** the number each voice is shown with, in the order they first speak; it never changes */
  private readonly numbers = new Map<number, number>();

  /** the call app can write one person in several ways, and the fullest one can come late */
  private readonly names: OneName;
  private learned = 0;

  constructor(private readonly myNames: string[] = []) {
    this.names = new OneName(myNames);
  }

  add(h: Heard): void {
    this.heard.push(h);
  }

  /** Everything said so far, in order. After the call (`done`), a call that only ever had one other person is theirs throughout. */
  lines(samples: CallSample[], done = false): Line[] {
    this.learn(samples);
    const them = this.heard.filter((h) => h.track === 'them');
    const read = them.map((h) => ({ h, names: this.marked(h, samples), voices: voicesOf(h, this.voices) }));
    this.known = knownVoices(read);
    const turns = read.flatMap(({ h, names, voices }) => turnsOf(h, names, voices, this.known)).sort((a, b) => a.startMs - b.startMs);
    const lines = [...turns.map((t) => this.line(t)), ...this.heard.filter((h) => h.track === 'me' && !isEcho(h, them)).map(mine)];
    const one = done ? onlyOther(samples, { myNames: this.myNames }) : null;
    if (one) for (const l of lines) if (l.track === 'them') l.speaker ??= one;
    return lines.filter((l) => l.text).sort((a, b) => a.startMs - b.startMs);
  }

  /** The line being said, cut where the speaker changes. Its last words may still have no voice: they go with the ones before. */
  live(h: Heard, samples: CallSample[]): Line[] {
    if (!h.words.length) return [];
    if (h.track === 'me') return [mine(h)];
    this.learn(samples);
    return turnsOf(h, this.mark(h, samples), voicesOf(h, this.voices), this.known).map((t) => this.line(t));
  }

  /** readings only ever get added */
  private learn(samples: CallSample[]): void {
    for (; this.learned < samples.length; this.learned++) this.names.learn(samples[this.learned]);
  }

  private mark(h: Heard, samples: CallSample[]): Marked {
    return marked(h, near(h, samples).map((s) => this.names.in(s)), this.myNames);
  }

  private marked(h: Heard, samples: CallSample[]): Marked {
    const kept = this.settled.get(h);
    const now = (name: string | null) => name && this.names.of(name);
    if (kept) return { words: kept.words.map(now), line: now(kept.line) };
    const names = this.mark(h, samples);
    if ((samples.at(-1)?.ms ?? 0) > h.endMs + NEAR_MS) this.settled.set(h, names);
    return names;
  }

  private line(t: Turn): Line {
    const line: Line = { track: 'them', startMs: t.startMs, endMs: t.endMs, speaker: t.name, text: join(t.words) };
    if (t.voice !== null) {
      if (!this.numbers.has(t.voice)) this.numbers.set(t.voice, this.numbers.size + 1);
      if (t.name === null) line.voice = this.numbers.get(t.voice);
    }
    return line;
  }
}

const mine = (h: Heard): Line => ({ track: 'me', startMs: h.startMs, endMs: h.endMs, speaker: null, text: join(h.words) });

export const speakerLabel = (l: Line): string => l.speaker ?? (l.track === 'me' ? 'You' : l.voice ? `Speaker ${l.voice}` : 'Other side');

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

export const markdownLine = (l: Line): string => `**${speakerLabel(l)}** (${clock(l.startMs)}): ${l.text}`;

export function markdown(title: string, lines: readonly Line[]): string {
  return `# ${title}\n\n${lines.map(markdownLine).join('\n\n')}\n`;
}
