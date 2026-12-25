// Short breaks in the sound, from a computer or a network that can't keep up. They make the voice model take one person
// for another, while the words still come through. So before it listens, a break is filled with the last sound before
// it, repeated and fading out, the way calls cover lost packets.

import { concat } from './diarizer';

/** this much is repeated: 10 ms. Pieces of 60 ms and more helped little on damaged recordings */
const PIECE = 160;
/** and it is gone after this much: 120 ms. A longer silence is a pause */
const FADE = 1920;
/** fewer samples of nothing than this are part of the sound: 2 ms */
const BREAK = 32;
const nothing = (x: number) => Math.abs(x) < 1e-5;

export class Cover {
  /** what is repeated */
  private piece: Float32Array = new Float32Array(0);
  /** the end of the sound since the last break */
  private recent: Float32Array = new Float32Array(0);
  /** samples of nothing so far */
  private silent = 0;
  /** how many short breaks there were: many of them mean that the computer was too busy to record well */
  breaks = 0;

  /** The same sound with its breaks filled; the samples given stay as they are. */
  fill(samples: Float32Array): Float32Array {
    const out = samples.slice();
    for (let from = 0, to = 0; from < out.length; from = to) {
      const quiet = nothing(samples[from]);
      while (to < out.length && nothing(samples[to]) === quiet) to++;
      if (quiet) {
        const before = this.silent;
        this.silent += to - from;
        if (this.silent < BREAK) continue;
        if (this.recent.length === PIECE) this.piece = this.recent;
        this.recent = new Float32Array(0);
        if (this.piece.length) for (let i = from, n = before; i < to && n < FADE; i++, n++) out[i] = this.piece[n % PIECE] * (1 - n / FADE);
      } else {
        if (this.silent >= BREAK && this.silent < FADE && this.piece.length) this.breaks++;
        const gap = this.silent < BREAK ? this.silent : 0;
        this.recent = concat(concat(this.recent, new Float32Array(gap)), samples.subarray(from, to)).slice(-PIECE);
        this.silent = 0;
      }
    }
    return out;
  }
}
