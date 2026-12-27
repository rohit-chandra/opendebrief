// Any sample rate to the 16 kHz that the models want, piece by piece. What 16 kHz can't hold is filtered out first: left in, it
// would come back as noise at pitches that were never there.

export const RATE = 16000;
/** the filter reaches this many of its own zero crossings to each side */
const REACH = 16;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export class Resampler {
  /** the filter at each place that an output sample can have between two input samples */
  private readonly phases = new Map<number, Float32Array>();
  private readonly half: number;
  private readonly up: number;
  private readonly down: number;
  /** input not yet used up, beginning at input sample `from` */
  private held: Float32Array;
  private from: number;
  private made = 0;
  private taken = 0;

  constructor(private readonly rate: number) {
    const d = gcd(rate, RATE);
    this.up = RATE / d;
    this.down = rate / d;
    this.half = Math.ceil(REACH * Math.max(1, rate / RATE));
    this.held = new Float32Array(this.half);
    this.from = -this.half;
  }

  push(samples: Float32Array): Float32Array {
    this.taken += samples.length;
    if (this.rate === RATE) return samples;
    const held = new Float32Array(this.held.length + samples.length);
    held.set(this.held);
    held.set(samples, this.held.length);
    this.held = held;
    return this.run(Infinity);
  }

  /** the last samples, which were still waiting for what comes after them */
  end(): Float32Array {
    if (this.rate === RATE) return new Float32Array(0);
    const all = Math.round((this.taken * RATE) / this.rate);
    const held = new Float32Array(this.held.length + this.half + 1);
    held.set(this.held);
    this.held = held;
    return this.run(all);
  }

  private run(most: number): Float32Array {
    const last = this.from + this.held.length - this.half - 1;
    // the output sample n is at input sample n * down / up
    const until = Math.min(most, Math.floor(((last + 1) * this.up - 1) / this.down) + 1);
    const out = new Float32Array(Math.max(0, until - this.made));
    for (let i = 0; i < out.length; i++) {
      const at = (this.made + i) * this.down;
      const whole = Math.floor(at / this.up);
      const filter = this.phase(at - whole * this.up);
      const start = whole - this.half + 1 - this.from;
      let sum = 0;
      for (let k = 0; k < filter.length; k++) sum += filter[k] * this.held[start + k];
      out[i] = sum;
    }
    this.made += out.length;
    const keep = Math.floor((this.made * this.down) / this.up) - this.half + 1 - this.from;
    if (keep > 0) {
      this.held = this.held.slice(keep);
      this.from += keep;
    }
    return out;
  }

  private phase(p: number): Float32Array {
    const known = this.phases.get(p);
    if (known) return known;
    const filter = new Float32Array(2 * this.half);
    // a little below half the smaller rate, so that the filter has room to fall off
    const cut = 0.95 * Math.min(1, RATE / this.rate);
    let sum = 0;
    for (let k = 0; k < filter.length; k++) {
      const x = k - this.half + 1 - p / this.up;
      const window = Math.abs(x) >= this.half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * x) / this.half);
      filter[k] = window * (x === 0 ? cut : Math.sin(Math.PI * cut * x) / (Math.PI * x));
      sum += filter[k];
    }
    for (let k = 0; k < filter.length; k++) filter[k] /= sum;
    this.phases.set(p, filter);
    return filter;
  }
}
