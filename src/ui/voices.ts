// The moving picture of the call: two bundles of fine lines, warm colours for you and cool ones for the other side, that swell with
// each voice. Drawn 30 times a second and only while it can be seen, because the speech engine needs the processor.

const STRANDS = 16;
const STEP = 8;
type Rgb = readonly [number, number, number];
/** each voice runs through its own hues, along its lines and across them */
const COLOR: Record<'me' | 'them', readonly Rgb[]> = {
  me: [[255, 226, 58], [255, 138, 30], [255, 52, 112], [236, 60, 214]],
  them: [[44, 244, 160], [18, 206, 255], [52, 112, 255], [152, 72, 255]],
};
type Voice = keyof typeof COLOR;

/** the colour at `at` (0 to 1) along a row of hues */
function hue(row: readonly Rgb[], at: number): string {
  const x = Math.max(0, Math.min(0.9999, at)) * (row.length - 1);
  const [a, b] = [row[Math.floor(x)], row[Math.floor(x) + 1]];
  return a.map((n, i) => Math.round(n + (b[i] - n) * (x % 1))).join(', ');
}

export class Voices {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly want: Record<Voice, number> = { me: 0, them: 0 };
  private readonly now: Record<Voice, number> = { me: 0, them: 0 };
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private last = 0;
  private t = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    requestAnimationFrame(this.frame);
  }

  /** 0 to 1 for each voice */
  set(level: Record<Voice, number>): void {
    this.want.me = Math.min(1, level.me * 2.2);
    this.want.them = Math.min(1, level.them * 2.2);
  }

  private readonly frame = (at: number): void => {
    requestAnimationFrame(this.frame);
    const dt = at - this.last;
    if (dt < 32 || !this.canvas.clientWidth) return;
    this.last = at;
    for (const v of ['me', 'them'] as const) {
      // up quickly, down slowly, the way a voice sounds
      const k = this.want[v] > this.now[v] ? 0.35 : 0.1;
      this.now[v] += (this.want[v] - this.now[v]) * k;
    }
    this.t += (Math.min(dt, 100) / 1000) * (this.still.matches ? 0 : 0.55 + 0.9 * Math.max(this.now.me, this.now.them));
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
    ctx.globalCompositeOperation = 'lighter';
    this.bundle('them', w, h, 0);
    this.bundle('me', w, h, 2.4);
  }

  private bundle(v: Voice, w: number, h: number, phase: number): void {
    const { ctx, t } = this;
    const loud = this.now[v];
    const reach = h * (0.2 + 0.28 * loud);
    const mid = h * 0.56;
    const side = v === 'me' ? 0.36 : 0.64;
    const bright = 0.72 + 0.28 * loud;
    ctx.lineWidth = 1.5;
    const drift = 0.14 * Math.sin(t * 0.6 + phase);
    const paint = (s: number, alpha: number) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      for (const u of [0, 0.2, 0.4, 0.6, 0.8, 1]) g.addColorStop(u, `rgba(${hue(COLOR[v], u * 0.75 + 0.12 + s * 0.6 + drift)}, ${alpha * Math.sin(Math.PI * u) ** 0.8 * Math.exp(-(((u - side) / 0.62) ** 2))})`);
      return g;
    };
    /** the height of strand s (-0.5 to 0.5) at x */
    const y = (s: number, x: number) => {
      const u = x / w;
      const swell = Math.exp(-(((u - side) / 0.3) ** 2));
      const wave = Math.sin(u * 6.2 + t * 1.3 + phase + s * 1.7) * 0.62 + Math.sin(u * 11.5 - t * 1.9 + phase * 2 + s * 3.1) * 0.38;
      return mid + reach * (0.25 + 0.75 * swell) * (wave + s * 0.9 * Math.sin(u * 3.4 + t * 0.7 + phase));
    };
    // a glowing body in two halves, then the lines over it
    for (const [from, to] of [[-0.5, 0], [0, 0.5]]) {
      ctx.fillStyle = paint((from + to) / 2, 0.2 + 0.2 * loud);
      ctx.beginPath();
      for (let x = 0; x <= w + STEP; x += STEP) ctx.lineTo(x, y(from, x));
      for (let x = w + STEP - ((w + STEP) % STEP); x >= 0; x -= STEP) ctx.lineTo(x, y(to, x));
      ctx.fill();
    }
    for (let i = 0; i < STRANDS; i++) {
      const s = i / (STRANDS - 1) - 0.5;
      ctx.strokeStyle = paint(s, bright);
      ctx.beginPath();
      for (let x = 0; x <= w + STEP; x += STEP) ctx.lineTo(x, y(s, x));
      ctx.stroke();
    }
  }
}
