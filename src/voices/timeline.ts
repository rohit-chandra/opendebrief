// Who speaks when, by voice alone: the voice model's answers for a whole call.

import type { VoiceBlock } from '../types';
import { VOICES } from './diarizer';

/** a voice must fill this share of a word to be the one that said it */
const ENOUGH = 0.25;

export class VoiceTimeline {
  private readonly blocks: VoiceBlock[] = [];

  add(b: VoiceBlock): void {
    this.blocks.push(b);
  }

  /** meeting time up to which the voices are known */
  get until(): number {
    const last = this.blocks.at(-1);
    return last ? last.ms + last.voices.length * 10 : 0;
  }

  /** The voice heard most between two times, or null. Where two talk at once, `before` wins a tie. */
  at(startMs: number, endMs: number, before: number | null = null): number | null {
    const heard = new Array<number>(VOICES).fill(0);
    for (let i = this.first(startMs); i < this.blocks.length && this.blocks[i].ms < endMs; i++) {
      const { ms, voices } = this.blocks[i];
      const to = Math.min(voices.length, Math.ceil((endMs - ms) / 10));
      for (let f = Math.max(0, Math.floor((startMs - ms) / 10)); f < to; f++) for (let v = 0; v < VOICES; v++) heard[v] += (voices[f] >> v) & 1;
    }
    let best = before ?? 0;
    for (let v = 0; v < VOICES; v++) if (heard[v] > heard[best]) best = v;
    return heard[best] * 10 >= ENOUGH * (endMs - startMs) && heard[best] > 0 ? best : null;
  }

  /** the first block that ends after a time */
  private first(ms: number): number {
    let lo = 0;
    let hi = this.blocks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.blocks[mid].ms + this.blocks[mid].voices.length * 10 <= ms) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
