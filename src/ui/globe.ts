// The globe of light: points on a ball that turns and ripples. It is large on the home page. When a call starts it moves
// beside the time, where it swells with the voices, in your colours when you talk and in the call's when the call does.
// The canvas is only as large as the globe, and the points are written into its pixels directly, which takes half the processor time
// of drawing 2,000 circles: speech recognition needs that time, also on a computer without a graphics card.

import { Glide } from './glide';
import { css, Picture } from './picture';

const POINTS = 2000;
/** while recording the globe is small, and one point in so many is enough */
const FEW = 3;
const TILT = 0.38;
/** how long it takes to move between the two places, in seconds */
const TRAVEL = 0.8;
/** steps from the first colour to the last, and how far a point goes towards white */
const HUES = 64;
const WHITEST = 0.35;
/** how far the loudest ripples and the glow get from the middle, compared with the globe */
const REACH = 2;

type Level = { me: number; them: number };
export type Spot = { x: number; y: number; r: number };

const mix = (a: number, b: number, part: number) => a + (b - a) * part;
const clamp = (x: number, top = 1) => Math.max(0, Math.min(top, x));
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
/** the hiss of an empty room is not a voice. Speech is mostly quiet with short peaks: the root brings the two closer */
export const loudness = (level: number) => Math.min(1, Math.sqrt(Math.max(0, level - 0.015)) * 1.25);

/** points spread evenly over a ball, as x, y, z */
export function ball(n: number): [number, number, number][] {
  const gold = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - y * y);
    return [Math.cos(i * gold) * r, y, Math.sin(i * gold) * r];
  });
}

/** the size of the globe that fits a space, with room for its ripples. In a space too low for a globe there is none */
export const radius = (width: number, height: number) => (height < 90 ? 0 : Math.min(150, height * 0.4, width * 0.3));

type Color = [number, number, number];
/** the steps between a few colours written as #rrggbb */
function shades(stops: string[]): Color[] {
  const rgb = stops.map((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)));
  return Array.from({ length: HUES }, (_, h) => {
    const p = (h / HUES) * (rgb.length - 1);
    const i = Math.floor(p);
    return rgb[i]!.map((v, k) => mix(v, rgb[i + 1]![k]!, p - i)) as Color;
  });
}

export class Globe extends Picture {
  private readonly points = ball(POINTS);
  private readonly shades = shades([css('--me'), css('--me-2'), css('--them'), css('--them-2')]);
  private readonly now = { me: new Glide(), them: new Glide() };
  private want: Level = { me: 0, them: 0 };
  private busy = false;
  private live = false;
  private turn = 0;
  private wave = 0;
  /** where it is, where it set off from, and how much of the way is behind it */
  private spot: Spot = { x: 0, y: 0, r: 0 };
  private shown = false;
  private from?: Spot;
  private way = 1;
  private image?: ImageData;

  /** `room`: the empty element in the page that the globe fills */
  constructor(canvas: HTMLCanvasElement, private readonly room: HTMLElement) {
    super(canvas);
  }

  /** `level`: 0 to 1 for each voice. `busy`: the app is getting ready, so it turns faster */
  set(level: Level, busy: boolean): void {
    this.want = { me: loudness(level.me), them: loudness(level.them) };
    this.busy = busy;
  }

  show(view: 'home' | 'live' | 'none'): void {
    const live = view === 'live';
    if (view !== 'none' && live !== this.live) {
      this.from = this.spot;
      this.way = this.shown ? 0 : 1;
      this.live = live;
    }
    this.shown = view !== 'none';
  }

  protected override place(dt: number, still: boolean): void {
    if (!this.shown) return;
    this.way = still ? 1 : Math.min(1, this.way + dt / TRAVEL);
    const box = this.room.getBoundingClientRect();
    const goal = { x: box.x + box.width / 2, y: box.y + box.height / 2, r: radius(box.width, box.height) };
    const gone = ease(this.way);
    this.spot = this.from && this.way < 1 ? { x: mix(this.from.x, goal.x, gone), y: mix(this.from.y, goal.y, gone), r: mix(this.from.r, goal.r, gone) } : goal;
    const half = Math.ceil(this.spot.r * REACH);
    const size = `${half * 2}px`;
    Object.assign(this.canvas.style, { left: `${Math.round(this.spot.x) - half}px`, top: `${Math.round(this.spot.y) - half}px`, width: size, height: size });
  }

  protected draw(w: number, _h: number, dt: number, flow: number): void {
    const me = this.now.me.step(this.want.me, dt);
    const them = this.now.them.step(this.want.them, dt);
    const loud = Math.max(me, them);
    const speed = this.busy ? 2.2 : 1;
    this.turn += flow * (0.25 + loud * 0.5) * speed;
    this.wave += flow * (1 + loud * 1.6) * speed;

    const { r } = this.spot;
    const { ctx, canvas } = this;
    if (this.image?.width !== canvas.width) this.image = new ImageData(canvas.width, canvas.height);
    else this.image.data.fill(0);
    // the canvas stands on whole pixels, the globe doesn't, so it moves without small jumps
    const cx = w / 2 + this.spot.x - Math.round(this.spot.x);
    const cy = w / 2 + this.spot.y - Math.round(this.spot.y);
    const scale = canvas.width / w;
    const gone = ease(this.way);

    /** 0 on the home page, 1 while recording */
    const small = this.live ? gone : 1 - gone;
    const R = r * (1 + 0.14 * loud);
    const rough = mix(0.26, 0.1 + loud * 0.42, small);
    // the whole globe takes the colour of whoever talks
    const lean = clamp(loud * 1.8);
    const side = me > them ? 0.06 : 0.9;
    const hue = (part: number) => this.shades[Math.floor(clamp(part) * (HUES - 1))]!;

    const [cos, sin, tiltCos, tiltSin, t] = [Math.cos(this.turn), Math.sin(this.turn), Math.cos(TILT), Math.sin(TILT), this.wave];
    const dot = mix(clamp(r / 110), 0.92, small);
    for (let i = 0; i < this.points.length; i++) {
      const seen = i % FEW ? 1 - small : 1;
      if (seen < 0.02) continue;
      const [a, b, c] = this.points[i]!;
      const swell = Math.sin(a * 3.1 + t * 1.1) * Math.sin(b * 3.7 - t * 0.9) * Math.sin(c * 2.9 + t * 0.7);
      const lift = Math.max(0, swell);
      const out = 1 + swell * rough;
      const px = a * cos + c * sin;
      const back = c * cos - a * sin;
      const py = b * tiltCos - back * tiltSin;
      const pz = b * tiltSin + back * tiltCos;
      const near = Math.max(0, (pz * out + 1.2) / 2.4);
      const far = (out * R * 1.2) / (1.35 - pz * 0.3);
      this.dot(
        (cx + px * far) * scale,
        (cy - py * far) * scale,
        (0.5 + near * 1.2 + lift * 0.8) * dot * scale,
        hue(mix(0.5 - py * 0.42 + px * 0.18, side + (px - py) * 0.1, lean)),
        clamp(lift * 0.55 + loud * 0.12, WHITEST),
        clamp((0.12 + near * near * 0.88) * seen),
      );
    }
    ctx.putImageData(this.image, 0, 0);

    const tone = hue(mix(0.6, side, lean)).map(Math.round).join(' ');
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.7);
    glow.addColorStop(0, `rgb(${tone} / ${0.2 + loud * 0.3})`);
    glow.addColorStop(1, `rgb(${tone} / 0)`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, w);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** one round point over what is there, with a soft edge. In pixels of the canvas */
  private dot(x: number, y: number, r: number, [red, green, blue]: Color, white: number, alpha: number): void {
    const { data, width, height } = this.image!;
    const right = Math.min(width - 1, Math.floor(x + r));
    const bottom = Math.min(height - 1, Math.floor(y + r));
    for (let j = Math.max(0, Math.floor(y - r)); j <= bottom; j++) {
      for (let i = Math.max(0, Math.floor(x - r)); i <= right; i++) {
        const cover = r + 0.5 - Math.sqrt((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2);
        if (cover <= 0) continue;
        const k = (j * width + i) * 4;
        const more = Math.min(1, cover) * alpha * 255;
        const sum = Math.min(255, data[k + 3]! + more);
        const part = more / sum;
        data[k] = mix(data[k]!, mix(red, 255, white), part);
        data[k + 1] = mix(data[k + 1]!, mix(green, 255, white), part);
        data[k + 2] = mix(data[k + 2]!, mix(blue, 255, white), part);
        data[k + 3] = sum;
      }
    }
  }
}
