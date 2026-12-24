// The moving picture of the call: a small liquid wave for each side that swells with its voice, in the colours of
// ui/colors.css. It is drawn on every frame, because uneven steps are what makes a slow wave look rough, and it stays
// cheap because it is small.

const STEP = 5;
type Voice = 'me' | 'them';
/** back to front. shift: where it is in the wave. pace: how fast it travels. tall, solid: compared with the front one */
const LAYERS = [
  { shift: 2.1, pace: 0.7, tall: 1, solid: 0.3 },
  { shift: 1.0, pace: 1, tall: 0.78, solid: 0.45 },
  { shift: 0, pace: 1.3, tall: 0.5, solid: 0.85 },
];
/** how long a wave takes to rise to a voice and to settle after it, in seconds */
const RISE = 0.16;
const SETTLE = 0.5;
/** the hiss of an empty room is not a voice */
const quiet = (level: number) => Math.max(0, level - 0.015);
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** a colour written as #rrggbb, see-through by alpha */
const fade = (hex: string, alpha: number) => `${hex}${Math.round(255 * Math.max(0, Math.min(1, alpha))).toString(16).padStart(2, '0')}`;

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

export class Voices {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly want: Record<Voice, number> = { me: 0, them: 0 };
  private readonly now: Record<Voice, Glide> = { me: new Glide(), them: new Glide() };
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly colors: Record<Voice, readonly [string, string]> = { me: [css('--me'), css('--me-2')], them: [css('--them'), css('--them-2')] };
  private last = 0;
  private t = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    requestAnimationFrame(this.frame);
  }

  /** 0 to 1 for each voice; null while nothing is recorded, when both move gently by themselves */
  set(level: Record<Voice, number> | null): void {
    // speech is mostly quiet with short peaks: the root brings the two closer
    this.want.me = level ? Math.min(1, Math.sqrt(quiet(level.me)) * 1.25) : 0.55;
    this.want.them = level ? Math.min(1, Math.sqrt(quiet(level.them)) * 1.25) : 0.55;
  }

  private readonly frame = (at: number): void => {
    requestAnimationFrame(this.frame);
    // a 120 or 144 Hz screen gets every second frame
    if (at - this.last < 12 || !this.canvas.clientWidth) return;
    const dt = Math.min(at - this.last, 50) / 1000;
    this.last = at;
    for (const v of ['me', 'them'] as const) this.now[v].step(this.want[v], dt);
    if (!this.still.matches) this.t += dt;
    this.draw();
  };

  private draw(): void {
    const { canvas, ctx } = this;
    const scale = Math.min(devicePixelRatio, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen';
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
