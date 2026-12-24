// The moving picture of the call: soft ribbons for each side that swell with its voice, in the colours of ui/colors.css.
// Drawn 30 times a second and only while it can be seen, because the speech engine needs the processor.

const STEP = 8;
type Voice = 'me' | 'them';
/** back to front: how far each ribbon of a voice is from the first, how tall it is and how solid */
const RIBBONS = [
  { shift: 1.9, tall: 1, solid: 0.42 },
  { shift: 0.9, tall: 0.78, solid: 0.62 },
  { shift: 0, tall: 0.55, solid: 0.92 },
];
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** a colour written as #rrggbb, see-through by alpha */
const fade = (hex: string, alpha: number) => `${hex}${Math.round(255 * Math.max(0, Math.min(1, alpha))).toString(16).padStart(2, '0')}`;

export class Voices {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly want: Record<Voice, number> = { me: 0, them: 0 };
  private readonly now: Record<Voice, number> = { me: 0, them: 0 };
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly colors: Record<Voice, readonly [string, string]> = { me: [css('--me'), css('--me-2')], them: [css('--them'), css('--them-2')] };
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
    ctx.globalCompositeOperation = 'screen';
    this.ribbons('them', w, h, 0);
    this.ribbons('me', w, h, 2.4);
  }

  private ribbons(v: Voice, w: number, h: number, phase: number): void {
    const { ctx, t } = this;
    const loud = this.now[v];
    const [from, to] = this.colors[v];
    const reach = h * (0.23 + 0.22 * loud);
    const mid = h * 0.54;
    const side = v === 'me' ? 0.37 : 0.63;
    const paint = (alpha: number) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, fade(from, 0));
      g.addColorStop(side - 0.2, fade(from, alpha));
      g.addColorStop(side + 0.2, fade(to, alpha));
      g.addColorStop(1, fade(to, 0));
      return g;
    };
    for (const { shift, tall, solid } of RIBBONS) {
      const p = phase + shift;
      const line = (x: number) => {
        const u = x / w;
        return Math.sin(u * 5.4 + t * 1.1 + p) * 0.68 + Math.sin(u * 9.2 - t * 1.5 + p * 1.7) * 0.32;
      };
      const y = (x: number, edge: number) => {
        const u = x / w;
        // full in the middle of its side, thin at both ends
        const swell = Math.exp(-(((u - side) / 0.27) ** 2));
        const body = 0.55 + 0.45 * Math.sin(u * 4.1 - t * 0.8 + p);
        return mid + reach * tall * swell * (line(x) + edge * body);
      };
      const path = (edge: number, back = false) => {
        for (let i = 0; i <= Math.ceil(w / STEP); i++) {
          const x = Math.min(w, (back ? Math.ceil(w / STEP) - i : i) * STEP);
          ctx.lineTo(x, y(x, edge));
        }
      };
      ctx.beginPath();
      path(-0.5);
      path(0.5, true);
      ctx.fillStyle = paint(solid * (0.75 + 0.25 * loud));
      ctx.fill();
      ctx.beginPath();
      path(-0.5);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = paint(1);
      ctx.stroke();
    }
  }
}
