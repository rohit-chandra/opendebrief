// Feeds the other side's sound to the voice model and puts its answers on meeting time. The model costs as much for
// silence as for speech, so long silence is left out, and time is kept in pieces around what was left out.

import type { VoiceBlock } from '../types';
import { Cover } from './cover';
import { HOP, TAIL_SAMPLES } from './diarizer';

export interface DiarizerLike {
  accept(samples: Float32Array): void;
  readonly ready: boolean;
  step(): Promise<Uint8Array>;
}

/** below this level nobody speaks (-60 dB) */
const QUIET = 1e-3;
/** audio missing for longer than this is a hole: the computer plays nothing */
const HOLE_MS = 40;
const IDLE_MS = 3000;
const samplesOf = (ms: number) => Math.round((ms / 1000) * 16000);

export class VoiceTrack {
  /** meeting time up to which audio was taken */
  private at: number | null = null;
  private fed = 0;
  private answered = 0;
  /** silence given since the last sound */
  private quiet = Infinity;
  private readonly cover = new Cover();
  /** the seconds in which the sound had short breaks */
  readonly breaks: number[] = [];
  /** from sample `from` on, the model's sound is what was heard at `ms` */
  private pieces: { from: number; ms: number }[] = [];

  constructor(
    private readonly model: DiarizerLike,
    private readonly out: (b: VoiceBlock) => void,
  ) {}

  push(startMs: number, samples: Float32Array): void {
    if (this.at !== null) {
      const hole = startMs - this.at;
      if (hole > HOLE_MS) {
        const silence = Math.min(samplesOf(hole), this.tail);
        this.feed(this.at, new Float32Array(silence));
        this.quiet += silence;
        this.at = startMs;
      } else if (hole < -HOLE_MS) {
        const skip = samplesOf(-hole);
        if (skip >= samples.length) return;
        samples = samples.subarray(skip);
      }
    }
    this.at ??= startMs;
    const loud = Math.sqrt(samples.reduce((s, x) => s + x * x, 0) / Math.max(1, samples.length)) > QUIET;
    if (loud) this.quiet = 0;
    if (loud || this.tail > 0) this.feed(this.at, samples);
    if (!loud) this.quiet += samples.length;
    this.at += samples.length / 16;
  }

  /** The other track is at nowMs: when the computer stopped playing, what was said last still gets its answer. */
  idle(nowMs: number): void {
    if (this.at !== null && nowMs - this.at > IDLE_MS) this.push(nowMs, new Float32Array(0));
  }

  finish(): void {
    if (this.at !== null) this.feed(this.at, new Float32Array(this.tail));
  }

  /** Runs the model on everything it can answer. One caller at a time. */
  async drain(): Promise<void> {
    while (this.model.ready) this.answer(await this.model.step());
  }

  /** silence still needed for the last sound's answer */
  private get tail(): number {
    return Math.max(0, TAIL_SAMPLES - this.quiet);
  }

  private feed(ms: number, samples: Float32Array): void {
    if (!samples.length) return;
    const last = this.pieces.at(-1);
    if (!last || Math.abs(last.ms + (this.fed - last.from) / 16 - ms) > 1) this.pieces.push({ from: this.fed, ms });
    this.fed += samples.length;
    const before = this.cover.breaks;
    this.model.accept(this.cover.fill(samples));
    const second = Math.floor(ms / 1000);
    if (this.cover.breaks > before && this.breaks.at(-1) !== second && this.breaks.length < 100) this.breaks.push(second);
  }

  private answer(voices: Uint8Array): void {
    let i = 0;
    while (i < voices.length) {
      const sample = (this.answered + i) * HOP;
      while (this.pieces.length > 1 && this.pieces[1].from <= sample) this.pieces.shift();
      const { from, ms } = this.pieces[0];
      const end = this.pieces[1] ? Math.min(voices.length, Math.ceil(this.pieces[1].from / HOP) - this.answered) : voices.length;
      this.out({ ms: ms + (sample - from) / 16, voices: voices.slice(i, end) });
      i = end;
    }
    this.answered += voices.length;
  }
}
