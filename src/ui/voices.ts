// The moving picture of the call: two bundles of fine lines, yellow for you and blue for the other side, that swell with
// each voice. Drawn 30 times a second and only while it can be seen, because the speech engine needs the processor.

const STRANDS = 13;
const STEP = 8;
const COLOR = { me: '245, 213, 71', them: '124, 196, 255' };
type Voice = keyof typeof COLOR;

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
    const reach = h * (0.13 + 0.34 * loud);
    const mid = h * 0.56;
    const side = v === 'me' ? 0.36 : 0.64;
    const fade = ctx.createLinearGradient(0, 0, w, 0);
    const bright = 0.34 + 0.5 * loud;
    fade.addColorStop(0, `rgba(${COLOR[v]}, 0)`);
    fade.addColorStop(side, `rgba(${COLOR[v]}, ${bright})`);
    fade.addColorStop(1, `rgba(${COLOR[v]}, 0)`);
    ctx.strokeStyle = fade;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < STRANDS; i++) {
      const s = i / (STRANDS - 1) - 0.5;
      ctx.beginPath();
      for (let x = 0; x <= w + STEP; x += STEP) {
        const u = x / w;
        const swell = Math.exp(-(((u - side) / 0.3) ** 2));
        const wave = Math.sin(u * 6.2 + t * 1.3 + phase + s * 1.7) * 0.62 + Math.sin(u * 11.5 - t * 1.9 + phase * 2 + s * 3.1) * 0.38;
        const y = mid + reach * (0.25 + 0.75 * swell) * (wave + s * 0.9 * Math.sin(u * 3.4 + t * 0.7 + phase));
        if (x) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  }
}
