// Live text for one track. The model costs as much for silence as for speech, so a pause detector decides when it
// runs, and each run is one stretch of speech: the model's stream is reset between runs, never inside one.

import type { Heard, Track, Word } from '../types';

export const RATE = 16000;
const WINDOW = 512;
const ms = (samples: number) => (samples / RATE) * 1000;
const samplesOf = (t: number) => Math.round((t / 1000) * RATE);

export interface VadLike {
  acceptWaveform(samples: Float32Array): void;
  isDetected(): boolean;
  isEmpty(): boolean;
  pop(): void;
  reset(): void;
}
/** The streaming recogniser: text pieces and the second each was said, since the last reset */
export interface StreamLike {
  accept(samples: Float32Array): void;
  result(): { tokens: string[]; timestamps: number[] };
  reset(): void;
}

/** heard before it was clear that someone talks (Loudness takes a second), and kept so that the first word is whole */
const PRE_ROLL_MS = 1100;
/** silence before the first word: without it the model drops that word */
const LEAD_MS = 500;
/** a pause this long ends a line; the model needs about a second of it to finish its last words */
const LINE_PAUSE_MS = 1200;
/** a pause this long ends the run */
const RUN_PAUSE_MS = 2000;
/** someone who never pauses still gets lines: after this long at the end of a sentence, or at the latest at the second */
const LONG_LINE_MS = 12_000;
const MAX_LINE_MS = 25_000;
/** audio missing for longer than this is a hole (the computer plays nothing), written as silence up to a run's pause */
const HOLE_MS = 40;
/** the model writes some marks as if they were words: " ," */
const MARKS = /^\s*[,.?!;:，。？！]+$/;

/** a word, and which of the run's tokens it begins with */
type Piece = Word & { token: number };

/**
 * A second opinion on the pause detector, which can take clear speech for silence for up to a minute. A second of sound that
 * is nearly as loud as the speech so far counts as speech too, if it rises and falls the way speech does: a fan doesn't.
 * A wrong yes only costs the model some time.
 */
class Loudness {
  private readonly last = new Float32Array(Math.round(RATE / WINDOW));
  private n = 0;
  /** how loud speech is on this track, from what the pause detector was sure of */
  private speech = 0;

  isSpeech(window: Float32Array, detected: boolean): boolean {
    let sum = 0;
    for (const x of window) sum += x * x;
    const now = Math.sqrt(sum / window.length);
    this.last[this.n++ % this.last.length] = now;
    if (detected) {
      this.speech = this.speech ? this.speech + (now - this.speech) * 0.002 : now;
      return true;
    }
    // the window itself has to be loud, or the end of every line would wait for the second to pass
    if (now < 0.3 * this.speech || !this.speech || this.n < this.last.length) return false;
    const mean = this.last.reduce((a, b) => a + b, 0) / this.last.length;
    return mean > 0.3 * this.speech && Math.min(...this.last) < 0.35 * Math.max(...this.last);
  }
}

export class TrackText {
  /** meeting time up to which audio was taken; null before the first */
  private at: number | null = null;
  private window: Float32Array = new Float32Array(0);
  private recent: Float32Array = new Float32Array(0);
  private lastSpeech = -Infinity;
  private readonly loudness = new Loudness();
  /** meeting time of the run's first sample given to the model */
  private runStart = 0;
  private open = false;
  /** tokens of this run already sent as lines */
  private sent = 0;
  /** the last of them. A model that looks for the user's words can still change its mind about earlier ones, and then their number changes */
  private last?: { token: string; at: number };
  private partial = '';
  /** the sound since the last line, for a model that takes over in the middle of the next one */
  private kept: { ms: number; samples: Float32Array }[] = [];

  constructor(
    private readonly track: Track,
    private readonly vad: VadLike,
    private readonly stream: StreamLike,
    private readonly out: { /** the line being said, so far; no words when there is none */ partial(h: Heard): void; final(h: Heard): void },
  ) {}

  /** seconds of audio the model was given by this call */
  push(startMs: number, samples: Float32Array): number {
    this.at ??= startMs;
    let given = 0;
    const hole = startMs - this.at;
    if (hole > HOLE_MS) {
      given += this.take(new Float32Array(samplesOf(Math.min(hole, RUN_PAUSE_MS + 200))));
      // after a short break the same sentence goes on, and the model still owes its last words
      if (this.open && hole > RUN_PAUSE_MS) this.close();
      this.at = startMs;
    } else if (hole < -HOLE_MS) {
      // already covered (silence was put there while this audio was late)
      const skip = samplesOf(-hole);
      if (skip >= samples.length) return given;
      samples = samples.subarray(skip);
    }
    for (let i = 0; i < samples.length; i += 1600) given += this.take(samples.subarray(i, i + 1600));
    return given;
  }

  /** The other track is at `nowMs`: a track that went quiet without sending silence still ends its line. */
  idle(nowMs: number): void {
    if (this.open && this.at !== null && nowMs - this.at > 3000) this.push(nowMs, new Float32Array(0));
  }

  /** a new recording, perhaps in another language */
  begin(): void {
    this.stream.reset();
  }

  /** Another model writes from here on. It gets the line that is being said from its beginning, so no word is cut or lost. */
  restart(): void {
    this.stream.reset();
    if (!this.open) return;
    this.sent = 0;
    this.runStart = this.kept[0]?.ms ?? this.at!;
    this.stream.accept(new Float32Array(samplesOf(LEAD_MS)));
    for (const k of this.kept) this.stream.accept(k.samples);
  }

  finish(): void {
    if (this.open) {
      this.take(new Float32Array(samplesOf(1000)));
      this.close();
    }
    this.vad.reset();
    this.at = null;
    this.window = new Float32Array(0);
    this.recent = new Float32Array(0);
    this.lastSpeech = -Infinity;
  }

  private take(samples: Float32Array): number {
    if (!samples.length || this.at === null) return 0;
    const from = this.at;
    this.at += ms(samples.length);
    this.detect(from, samples);
    const quiet = this.at - this.lastSpeech;
    if (!this.open) {
      this.recent = concat(this.recent, samples);
      if (quiet > LINE_PAUSE_MS) {
        this.recent = this.recent.slice(-samplesOf(PRE_ROLL_MS));
        return 0;
      }
      this.open = true;
      this.sent = 0;
      this.stream.accept(new Float32Array(samplesOf(LEAD_MS)));
      this.runStart = this.at - ms(this.recent.length);
      samples = this.recent;
      this.recent = new Float32Array(0);
    }
    this.stream.accept(samples);
    this.kept.push({ ms: this.at - ms(samples.length), samples });
    // noise without a word never becomes a line
    this.keepFrom(this.at - MAX_LINE_MS - RUN_PAUSE_MS);
    const words = this.words();
    // the pause detector can miss a soft start that the model did hear: a word just said is no pause either
    const pause = Math.min(quiet, words.length ? this.at - words.at(-1)!.ms : Infinity);
    this.read(words, pause);
    if (pause >= RUN_PAUSE_MS) this.close();
    return samples.length / RATE;
  }

  private detect(from: number, samples: Float32Array): void {
    const all = concat(this.window, samples);
    const start = from - ms(this.window.length);
    let i = 0;
    for (; i + WINDOW <= all.length; i += WINDOW) {
      const window = all.slice(i, i + WINDOW);
      this.vad.acceptWaveform(window);
      if (this.loudness.isSpeech(window, this.vad.isDetected())) this.lastSpeech = start + ms(i + WINDOW);
    }
    this.window = all.slice(i);
    while (!this.vad.isEmpty()) this.vad.pop();
  }

  private words(): Piece[] {
    const { tokens, timestamps } = this.stream.result();
    const words: Piece[] = [];
    for (let i = this.unsent(tokens, timestamps); i < tokens.length; i++) {
      const text = tokens[i];
      const at = Math.max(this.runStart, this.runStart + (timestamps[i] ?? 0) * 1000 - LEAD_MS);
      const last = words.at(-1);
      if (MARKS.test(text)) {
        // it belongs to the word before it; when that word's line was already sent, there is nothing to put it on
        if (last?.text.trim()) last.text += text.trim();
        continue;
      }
      // a token starts a word when it begins with a space; two in a row are one space
      if (!last || (/^\s/.test(text) && last.text.trim())) words.push({ text, ms: at, token: i });
      else if (!last.text.trim()) words[words.length - 1] = { text: last.text + text.trimStart(), ms: at, token: i };
      else last.text += text;
    }
    return words.filter((w) => w.text.trim());
  }

  /** the first token that no line has yet */
  private unsent(tokens: string[], timestamps: number[]): number {
    const last = this.last;
    if (!this.sent || !last || (tokens[this.sent - 1] === last.token && timestamps[this.sent - 1] === last.at)) return this.sent;
    const next = timestamps.findIndex((t) => t > last.at);
    return next < 0 ? tokens.length : next;
  }

  private read(words: Piece[], quiet: number): void {
    const text = join(words);
    if (words.length) {
      const long = this.at! - words[0].ms;
      if (quiet >= LINE_PAUSE_MS || (long >= LONG_LINE_MS && /[.?!。？！]$/.test(text))) return this.send(words);
      // cut while someone talks: the last word may be half said, so it starts the next line
      if (long >= MAX_LINE_MS) return words.length > 1 ? this.send(words.slice(0, -1), words.at(-1)) : this.send(words);
    }
    if (text !== this.partial) {
      this.partial = text;
      this.out.partial({ track: this.track, startMs: words[0]?.ms ?? this.at!, endMs: this.at!, words: words.map(plain) });
    }
  }

  private keepFrom(from: number): void {
    while (this.kept.length && this.kept[0].ms + ms(this.kept[0].samples.length) <= from) this.kept.shift();
    const first = this.kept[0];
    if (first && first.ms < from) this.kept[0] = { ms: from, samples: first.samples.subarray(samplesOf(from - first.ms)) };
  }

  private send(words: Piece[], next?: Piece): void {
    const { tokens, timestamps } = this.stream.result();
    this.sent = next?.token ?? tokens.length;
    this.last = { token: tokens[this.sent - 1], at: timestamps[this.sent - 1] };
    const endMs = next?.ms ?? Math.max(words.at(-1)!.ms + 200, Math.min(this.lastSpeech, this.at!));
    // while someone talks on, the next word can have begun before this one was known
    this.keepFrom(next ? next.ms - 100 : this.at! - this.lastSpeech >= LINE_PAUSE_MS ? endMs : words.at(-1)!.ms + 300);
    this.partial = '';
    this.out.partial({ track: this.track, startMs: endMs, endMs, words: [] });
    this.out.final({ track: this.track, startMs: words[0].ms, endMs, words: words.map(plain) });
  }

  private close(): void {
    const words = this.words();
    if (words.length) this.send(words);
    this.stream.reset();
    this.kept = [];
    this.open = false;
    this.sent = 0;
  }
}

const plain = ({ text, ms }: Piece): Word => ({ text, ms });

export const join = (words: readonly Word[]): string => words.map((w) => w.text).join('').replace(/\s+/g, ' ').trim();

function concat(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
