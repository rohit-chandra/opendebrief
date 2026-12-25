// The picture on the home page, of what the app does: threads of sound come in from the left, untangle, and break into
// words on neat lines. It has the colours of both sides of a call, from ui/colors.css.

import { css, Picture } from './picture';
import { Glide } from './glide';

type Rgb = readonly [number, number, number];
const LINES = 8;
/** words on a line before they come round again; a line is longer than the picture, so that is never seen */
const WORDS = 40;
/** as parts of the width: the space each word brings with it, half of which opens between two of them */
const SPACE = 0.018;
/** how fast words travel, in widths a second */
const PACE = 0.045;
const STEP = 4;

/** from 0 to 1 between a and b, starting and ending gently */
export const ease = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
/** always the same number for the same n, from 0 to 1 */
const chance = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** where each word of a line starts and how long it is, and how long they all are together */
export function wordsOf(line: number): { words: [at: number, length: number][]; all: number } {
  const words: [number, number][] = [];
  let all = 0;
  for (let i = 0; i < WORDS; i++) {
    const length = 0.022 + 0.05 * chance(line * 71 + i);
    words.push([all, length]);
    all += length + SPACE;
  }
  return { words, all };
}

export class Writing extends Picture {
  private readonly hues: readonly Rgb[] = ['--me', '--me-2', '--them', '--them-2'].map((name) => {
    const hex = css(name);
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
  });
  private readonly lines = Array.from({ length: LINES }, (_, i) => wordsOf(i));
  private readonly rush = new Glide();
  private busy = false;
  // not the first moment, when the threads happen to lie flat
  private t = 5;

  /** the app is getting ready: everything moves faster */
  set(busy: boolean): void {
    this.busy = busy;
  }

  protected draw(w: number, h: number, dt: number, flow: number): void {
    this.t += flow * (1 + 1.6 * this.rush.step(this.busy ? 1 : 0, dt));
    this.ctx.lineCap = 'round';
    for (let i = 0; i < LINES; i++) this.line(i, w, h);
  }

  private line(i: number, w: number, h: number): void {
    const { ctx, t } = this;
    const { words, all } = this.lines[i];
    /** 0 for the top line, 1 for the bottom one */
    const f = i / (LINES - 1);
    const written = h / 2 + (f - 0.5) * h * 0.78;
    // lines of text have uneven ends
    const end = 0.84 + 0.15 * chance(i * 3 + 1);
    const thick = h / 40;
    const y = (u: number) => {
      const start = Math.sin((Math.min(1, u / 0.3) * Math.PI) / 2) ** 2;
      const loud = 0.68 + 0.32 * Math.sin(t * 1.3 - u * 5);
      const sound = Math.sin(u * 17 - t * 2 + f * 2.7) * 0.62 + Math.sin(u * 27 - t * 2.8 + f * 4.3) * 0.26;
      const thread = h / 2 + start * h * (0.44 * loud * sound + (f - 0.5) * 0.12);
      return thread + (written - thread) * ease(0.3, 0.62, u);
    };
    const moved = (t * PACE + chance(i + 9)) % all;
    for (const [at, length] of words) {
      for (const round of [0, -all]) {
        const from = at + moved + round;
        const to = from + length + SPACE;
        if (to < 0 || from > 1) continue;
        // still one thread on the left; the spaces open and the words get their weight as they arrive
        const word = ease(0.36, 0.6, (from + to) / 2);
        const a = from + (word * SPACE) / 2;
        const b = to - (word * SPACE) / 2;
        const middle = (a + b) / 2;
        const seen = ease(0, 0.14, middle) * (1 - ease(end - 0.12, end, middle)) * (0.72 + 0.28 * word);
        if (seen < 0.01) continue;
        ctx.strokeStyle = this.hue(f * 0.82 + middle * 0.18, seen);
        ctx.lineWidth = 1.5 + word * (thick - 1.5);
        ctx.beginPath();
        const points = Math.max(2, Math.ceil(((b - a) * w) / STEP));
        for (let p = 0; p <= points; p++) {
          const u = a + ((b - a) * p) / points;
          ctx.lineTo(u * w, y(u));
        }
        ctx.stroke();
      }
    }
  }

  /** the colour at x (0 to 1) from your hues to the other side's */
  private hue(x: number, alpha: number): string {
    const at = Math.max(0, Math.min(0.9999, x)) * (this.hues.length - 1);
    const [a, b] = [this.hues[Math.floor(at)], this.hues[Math.floor(at) + 1]];
    return `rgba(${a.map((n, k) => Math.round(n + (b[k] - n) * (at % 1))).join(', ')}, ${alpha.toFixed(3)})`;
  }
}
