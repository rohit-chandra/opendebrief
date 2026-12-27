// The sound of a file on one clock: from its first moment on without a hole, in pieces of a second at 16 kHz.

import { RATE, Resampler } from './resample';

/** a jump in the file's own times smaller than this is only rounding */
const JUMP = 0.04;
/** and a pause longer than this is a clock that was set, not a pause */
const LONGEST = 3600;

export class Timeline {
  private resampler?: { rate: number; run: Resampler };
  private piece = new Float32Array(RATE);
  private filled = 0;
  /** whole pieces given so far */
  private given = 0;
  /** where the file's clock should be next, in seconds */
  private next = 0;
  /** what is taken off the file's own times */
  private offset: number | null = null;

  /** late: the sound may begin late in the file, and that counts (a recording of this app). Otherwise only a short wait counts */
  constructor(
    private readonly out: (ms: number, samples: Float32Array) => Promise<void>,
    private readonly late: boolean,
  ) {}

  /** at: when it is played, in seconds of the file's own clock */
  async push(at: number, rate: number, samples: Float32Array): Promise<void> {
    this.offset ??= !this.late && at > 10 ? at : 0;
    let from = at - this.offset;
    if (from - this.next > LONGEST) {
      this.offset += from - this.next;
      from = this.next;
    }
    if (from - this.next > JUMP) {
      await this.finishRun();
      for (let left = Math.round((from - this.at) * RATE); left > 0; left -= RATE) await this.add(new Float32Array(Math.min(left, RATE)));
      this.next = from;
    } else if (this.next - from > JUMP) {
      // before the beginning, or played already
      const skip = Math.round((this.next - from) * rate);
      if (skip >= samples.length) return;
      samples = samples.subarray(skip);
    }
    if (this.resampler?.rate !== rate) {
      await this.finishRun();
      this.resampler = { rate, run: new Resampler(rate) };
    }
    this.next += samples.length / rate;
    await this.add(this.resampler!.run.push(samples));
  }

  async end(): Promise<void> {
    await this.finishRun();
    if (this.filled) await this.out(this.given * 1000, this.piece.slice(0, this.filled));
    this.filled = 0;
  }

  /** seconds given or waiting to be given */
  private get at(): number {
    return this.given + this.filled / RATE;
  }

  private async finishRun(): Promise<void> {
    const run = this.resampler?.run;
    this.resampler = undefined;
    if (run) await this.add(run.end());
  }

  private async add(samples: Float32Array): Promise<void> {
    while (samples.length) {
      const n = Math.min(samples.length, RATE - this.filled);
      this.piece.set(samples.subarray(0, n), this.filled);
      this.filled += n;
      samples = samples.subarray(n);
      if (this.filled < RATE) return;
      const full = this.piece;
      this.piece = new Float32Array(RATE);
      this.filled = 0;
      await this.out(this.given++ * 1000, full);
    }
  }
}
