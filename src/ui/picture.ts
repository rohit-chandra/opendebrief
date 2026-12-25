/** a colour from ui/colors.css */
export const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A canvas that is drawn again on every frame while it can be seen, because uneven steps are what makes slow motion look rough. */
export abstract class Picture {
  protected readonly ctx: CanvasRenderingContext2D;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private last = 0;

  constructor(protected readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    requestAnimationFrame(this.frame);
  }

  /** before a frame, to put the canvas where the picture will be */
  protected place(_dt: number, _still: boolean): void {}

  /** `dt`: seconds since the last frame. `flow`: the same, or 0 when the system is set to reduce motion. */
  protected abstract draw(w: number, h: number, dt: number, flow: number): void;

  private readonly frame = (at: number): void => {
    requestAnimationFrame(this.frame);
    // a 120 or 144 Hz screen gets every second frame
    if (at - this.last < 12) return;
    const dt = Math.min(at - this.last, 50) / 1000;
    this.last = at;
    const { canvas, ctx } = this;
    this.place(dt, this.still.matches);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.draw(w, h, dt, this.still.matches ? 0 : dt);
  };
}
