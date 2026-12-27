// While a model is downloaded, the globe is made of the part that has arrived: its points fly in from outside, and some write the
// percentage in front of it. A point that has set off flies by the clock and not by the download, so an uneven connection can't
// make it stutter, and the points of the number are on springs, so they turn to their next place instead of jerking.

const mix = (a: number, b: number, part: number) => a + (b - a) * part;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** starts and stops gently, in place and in speed */
const gentle = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
/** from now towards a value, the same on any screen's frame rate */
const towards = (now: number, to: number, speed: number, dt: number) => mix(now, to, 1 - Math.exp(-dt * speed));
/** the same scattered numbers for a point every time, 0 to 1 */
const chance = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** how much must have arrived before this point sets off */
export const due = (i: number) => chance(i, 1) * 0.97;
/** how long a point flies in, at least and at most, and how long it takes to leave, in seconds */
const FLIGHT = [2.1, 3.6] as const;
const LEAVE = 1.7;
/** a number stays at least this long, so that it can be read on a fast connection */
const HOLD = 0.45;
/** the breath of the globe when everything is here, in seconds */
const BREATH = 1.7;
/** the points of the number fly into the globe, and are gone after this many seconds */
const JOIN = 1.8;

export interface Load {
  part: number;
  /** what arrived is being unpacked */
  unpacking: boolean;
}
/** a point of the number. x and y are pixels from the middle of the globe */
interface Dot {
  i: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  /** its place in the number, or null for one that the number doesn't need now */
  at: string | null;
  tx: number;
  ty: number;
  /** 1 when it comes from outside to write the first number, down to 0 */
  new: number;
}
type Place = [key: string, x: number, y: number];

export class Forming {
  /** where the last point asked for with `fly` is, in pixels from the middle */
  x = 0;
  y = 0;
  /** how far the globe has stepped back behind the number */
  private back = 0;
  private readonly way: Float32Array;
  private load: Load | null = null;
  private settled = true;
  private time = 0;
  private breathing = BREATH;
  private dots: Dot[] = [];
  private text = '';
  private held = 0;
  private joining = 0;
  private r = 0;
  private chars = new Map<string, { wide: number; places: Place[] }>();

  constructor(points: number) {
    this.way = new Float32Array(points).fill(1);
  }

  /** null: nothing is downloaded, and the globe is whole. done: because everything is here */
  set(load: Load | null, done = false): void {
    if (this.load && !load && done) this.breathing = 0;
    // while something is unpacked, the globe stays as it is
    this.load = load && { ...load, part: load.unpacking && this.load ? this.load.part : load.part };
    if (load) this.settled = false;
  }

  /** nothing has arrived yet: every point is outside */
  scatter(): void {
    this.way.fill(0);
    this.dots = [];
    this.text = '';
    this.settled = false;
  }

  /** whether there is anything to do besides drawing a whole globe */
  get active(): boolean {
    return !this.settled;
  }
  /** a soft swell and glow when everything is here, 0 to 1 and back */
  get breath(): number {
    return Math.sin(gentle(clamp(this.breathing / BREATH)) * Math.PI);
  }

  /** `still`: the system is set to reduce motion, so everything is where it belongs at once */
  step(dt: number, still: boolean, r: number): void {
    this.breathing = still ? BREATH : Math.min(BREATH, this.breathing + dt);
    if (this.settled) return;
    this.time += still ? 0 : dt;
    const { load, way } = this;
    let whole = true;
    for (let i = 0; i < way.length; i++) {
      const here = !load || load.part >= due(i);
      way[i] = still ? Number(here) : clamp(way[i]! + (here ? dt / mix(...FLIGHT, chance(i, 6)) : -dt / LEAVE));
      if (way[i]! < 1) whole = false;
    }
    const counts = !!load && !load.unpacking && r > 0;
    this.back = still ? Number(counts) : towards(this.back, Number(counts), 2.6, dt);
    this.held += dt;
    this.joining = counts ? 0 : this.joining + dt;
    if (counts) {
      if (Math.abs(r - this.r) > 0.5) {
        this.r = r;
        this.chars.clear();
        if (this.text) this.write(this.text);
      }
      const text = `${Math.floor(load.part * 100)}%`;
      if (text !== this.text && (!this.text || this.held >= HOLD)) {
        this.write(text);
        this.held = 0;
      }
    } else if (still || this.joining > JOIN) {
      this.dots = [];
      this.text = '';
    }
    if (!load && whole && !this.dots.length) {
      this.back = 0;
      this.settled = true;
    }
  }

  /** Puts point `i`, whose place on the globe is (x, y), where it is now. `past` looks that much back along its way. Returns how much of the way is behind it. */
  fly(i: number, x: number, y: number, r: number, past = 0): number {
    const e = gentle(Math.max(0, this.way[i]! - past));
    const turn = chance(i, 2) * 2 * Math.PI + this.time * (0.05 + chance(i, 3) * 0.06) + e * 1.9;
    const far = r * mix(1.35 + chance(i, 4) * 0.55, 0.95, e);
    this.x = mix(Math.cos(turn) * far, x, e);
    this.y = mix(Math.sin(turn) * far * mix(0.62, 1, e), y, e);
    return e;
  }

  /** how bright the globe may be here: nearly dark right behind the number, so that it can be read */
  hush(x: number, y: number, r: number): number {
    if (this.back < 0.01) return 1;
    const off = Math.max(Math.abs(x) / (r * 0.86), Math.abs(y) / (r * 0.36));
    const p = clamp((off - 0.8) / 0.6);
    return mix(1, 0.06 + 0.8 * p * p * (3 - 2 * p), this.back);
  }

  /** a light that wanders slowly outside, 0 to 1 */
  twinkle = (i: number) => 0.5 + 0.5 * Math.sin(this.time * 1.3 + i);

  /** Draws the number. `home` says where a point of it belongs once the number joins the globe. */
  number(dt: number, still: boolean, home: (i: number) => { x: number; y: number }, draw: (x: number, y: number, size: number, tone: number, white: number, alpha: number) => void): void {
    const step = this.pitch();
    const joins = this.joining > 0;
    for (const o of this.dots) {
      const wave = Math.sin((o.tx / this.r) * 3.4 - this.time * 2 + (o.ty / this.r) * 2.2);
      const shown = joins ? this.joining < JOIN * 0.55 : o.at !== null;
      const to = joins ? home(o.i) : { x: o.tx, y: o.ty };
      const pull = joins ? 4 + chance(o.i, 5) * 3 : o.new ? 4 + chance(o.i, 5) * 2.5 : 12 + chance(o.i, 5) * 5;
      if (still) {
        [o.x, o.y, o.alpha] = [to.x, to.y, Number(shown)];
        o.size = step * 0.42;
      } else {
        spring(o, to.x, to.y, pull, dt);
        const speed = joins ? 3 : o.new ? 4 : 11;
        o.alpha = towards(o.alpha, Number(shown), speed, dt);
        o.size = towards(o.size, shown ? step * 0.42 * (1 + wave * 0.1) : 0, speed, dt);
        o.new = Math.max(0, o.new - dt / 1.6);
      }
      if (o.alpha > 0.01) draw(o.x, o.y, o.size, o.x / (this.r * 1.9) + 0.5, 0.22 + 0.3 * clamp(wave), o.alpha);
    }
  }

  /** the distance between the points of the number */
  private pitch = () => Math.max(2.5, this.r * 0.035);

  /** Gives every point of the number a place. The points of a digit that doesn't change keep theirs. */
  private write(text: string): void {
    const first = !this.text;
    this.text = text;
    const chars = [...text].map((c) => this.char(c));
    let left = -chars.reduce((n, c) => n + c.wide, 0) / 2;
    const want = new Map<string, [number, number]>();
    chars.forEach((c, i) => {
      // counted from the right, so that the percent sign is the same one in 9% and in 10%
      for (const [key, x, y] of c.places) want.set(`${chars.length - i}:${key}`, [left + c.wide / 2 + x, y]);
      left += c.wide;
    });
    const free: Dot[] = [];
    for (const o of this.dots) {
      const to = o.at === null ? undefined : want.get(o.at);
      if (to) {
        [o.tx, o.ty] = to;
        want.delete(o.at!);
      } else {
        o.at = null;
        free.push(o);
      }
    }
    for (const [at, [x, y]] of want) {
      let nearest = -1;
      let gap = Infinity;
      free.forEach((o, i) => {
        const d = (o.x - x) ** 2 + (o.y - y) ** 2;
        if (d < gap) [nearest, gap] = [i, d];
      });
      const o = nearest < 0 ? this.fresh() : free.splice(nearest, 1)[0]!;
      if (first) {
        const from = chance(o.i, 2) * 2 * Math.PI;
        Object.assign(o, { x: Math.cos(from) * this.r * 1.7, y: Math.sin(from) * this.r * 1.1, new: 1 });
      } else if (o.alpha < 0.03) {
        // one that is out of sight starts right beside its place
        Object.assign(o, { x: x + (chance(o.i, 3) - 0.5) * this.pitch() * 3, y: y + (chance(o.i, 4) - 0.5) * this.pitch() * 3, vx: 0, vy: 0 });
      }
      Object.assign(o, { at, tx: x, ty: y });
    }
  }
  private fresh(): Dot {
    const o = { i: this.dots.length, x: 0, y: 0, vx: 0, vy: 0, size: 0, alpha: 0, at: null, tx: 0, ty: 0, new: 0 };
    this.dots.push(o);
    return o;
  }

  /** the points of one character, from its middle. All digits are equally wide, so the others don't move when one changes */
  private char(c: string): { wide: number; places: Place[] } {
    const known = this.chars.get(c);
    if (known) return known;
    const size = this.r * (this.r < 70 ? 0.88 : 0.7);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.ceil(size * 1.3);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.font = `700 ${size}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textAlign = 'center';
    const mid = canvas.width / 2;
    const { actualBoundingBoxAscent: tall } = ctx.measureText('0');
    ctx.fillText(c, mid, mid + tall / 2);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.width);
    const step = this.pitch();
    const places: Place[] = [];
    const n = Math.floor(mid / step);
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const [x, y] = [i * step, j * step];
        if (data[(Math.floor(mid + y) * canvas.width + Math.floor(mid + x)) * 4 + 3]! > 120) places.push([`${i},${j}`, x, y]);
      }
    }
    const wide = c === '%' ? ctx.measureText(c).width : Math.max(...[...'0123456789'].map((d) => ctx.measureText(d).width));
    const made = { wide, places };
    this.chars.set(c, made);
    return made;
  }
}

/** A spring that doesn't bounce, worked out exactly, so that a long frame can't make it jump. It keeps its speed when its goal changes. */
export function spring(o: { x: number; y: number; vx: number; vy: number }, x: number, y: number, pull: number, dt: number): void {
  const e = Math.exp(-pull * dt);
  const gx = o.x - x;
  const gy = o.y - y;
  const px = (o.vx + pull * gx) * dt;
  const py = (o.vy + pull * gy) * dt;
  o.vx = (o.vx - pull * px) * e;
  o.vy = (o.vy - pull * py) * e;
  o.x = x + (gx + px) * e;
  o.y = y + (gy + py) * e;
}
