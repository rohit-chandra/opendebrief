/** how long it takes to rise to a value and to settle after it, in seconds */
const RISE = 0.16;
const SETTLE = 0.5;

/** Follows a value that jumps ten times a second without a kink: its speed changes gradually too, on any screen's frame rate. */
export class Glide {
  at = 0;
  private speed = 0;

  step(to: number, dt: number): number {
    const w = 2 / (to > this.at ? RISE : SETTLE);
    const e = Math.exp(-w * dt);
    const gap = this.at - to;
    const pull = (this.speed + w * gap) * dt;
    this.speed = (this.speed - w * pull) * e;
    this.at = Math.max(0, to + (gap + pull) * e);
    return this.at;
  }
}
