// The moving picture of the call while it is recorded: a small liquid wave for each side that swells with its voice, in
// the colours of ui/colors.css.

import { Glide } from './glide';
import { css, Picture } from './picture';

const STEP = 5;
type Voice = 'me' | 'them';
/** back to front. shift: where it is in the wave. pace: how fast it travels. tall, solid: compared with the front one */
const LAYERS = [
  { shift: 2.1, pace: 0.7, tall: 1, solid: 0.3 },
  { shift: 1.0, pace: 1, tall: 0.78, solid: 0.45 },
  { shift: 0, pace: 1.3, tall: 0.5, solid: 0.85 },
];
/** the hiss of an empty room is not a voice */
const quiet = (level: number) => Math.max(0, level - 0.015);
/** a colour written as #rrggbb, see-through by alpha */
const fade = (hex: string, alpha: number) => `${hex}${Math.round(255 * Math.max(0, Math.min(1, alpha))).toString(16).padStart(2, '0')}`;

export class Voices extends Picture {
  private readonly want: Record<Voice, number> = { me: 0, them: 0 };
  private readonly now: Record<Voice, Glide> = { me: new Glide(), them: new Glide() };
  private readonly colors: Record<Voice, readonly [string, string]> = { me: [css('--me'), css('--me-2')], them: [css('--them'), css('--them-2')] };
  private t = 0;

  /** 0 to 1 for each voice */
  set(level: Record<Voice, number>): void {
    // speech is mostly quiet with short peaks: the root brings the two closer
    for (const v of ['me', 'them'] as const) this.want[v] = Math.min(1, Math.sqrt(quiet(level[v])) * 1.25);
  }

  protected draw(w: number, h: number, dt: number, flow: number): void {
    for (const v of ['me', 'them'] as const) this.now[v].step(this.want[v], dt);
    this.t += flow;
    this.ctx.globalCompositeOperation = 'screen';
    this.wave('them', w, h, 0.6, 2.6);
    this.wave('me', w, h, 0.4, 0);
  }

  /** `side`: where the middle of this voice is, as a part of the width */
  private wave(v: Voice, w: number, h: number, side: number, phase: number): void {
    const { ctx, t } = this;
    const loud = this.now[v].at;
    const [from, to] = this.colors[v];
    const mid = h / 2;
    // a hair of colour is left when nobody talks
    const reach = 1 + (h / 2 - 2) * loud;
    const points = Math.ceil(w / STEP);
    for (const { shift, pace, tall, solid } of LAYERS) {
      const p = phase + shift;
      const edge = (i: number, below: boolean): [number, number] => {
        const u = i / points;
        // nothing at both ends, with no visible start: the square of a cosine around its side
        const off = (u - side) / (u < side ? side : 1 - side);
        const swell = Math.cos((off * Math.PI) / 2) ** 2;
        const a = Math.sin(u * 7 - t * pace * 1.5 + p);
        const b = Math.sin(u * 11 - t * pace * 0.9 + p * 1.6);
        // the two edges breathe apart, so the shape flows instead of only going up and down
        const body = below ? -(0.5 + 0.3 * b - 0.2 * a) : 0.5 + 0.35 * a + 0.15 * b;
        return [u * w, mid - reach * tall * swell * body];
      };
      const paint = ctx.createLinearGradient(0, 0, w, 0);
      paint.addColorStop(0, fade(from, 0));
      paint.addColorStop(side - 0.25, fade(from, solid));
      paint.addColorStop(side + 0.25, fade(to, solid));
      paint.addColorStop(1, fade(to, 0));
      ctx.fillStyle = paint;
      ctx.beginPath();
      this.curve(points, (i) => edge(i, false));
      this.curve(points, (i) => edge(points - i, true));
      ctx.fill();
    }
  }

  /** through the middle of each pair of points, so there are no corners */
  private curve(points: number, at: (i: number) => [number, number]): void {
    let [x, y] = at(0);
    this.ctx.lineTo(x, y);
    for (let i = 1; i <= points; i++) {
      const [nx, ny] = at(i);
      this.ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      [x, y] = [nx, ny];
    }
    this.ctx.lineTo(x, y);
  }
}
