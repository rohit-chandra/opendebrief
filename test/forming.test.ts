import { describe, expect, it } from 'vitest';
import { share } from '../src/ui/arriving';
import { due, Forming, spring } from '../src/ui/forming';
import { Pace } from '../src/ui/pace';

const FRAME = 1 / 60;
/** runs it for some seconds. Without a radius there is no number, which needs a real canvas */
const run = (f: Forming, seconds: number, still = false) => {
  for (let t = 0; t < seconds; t += FRAME) f.step(FRAME, still, 0);
};
const POINTS = 300;
const here = (f: Forming) => Array.from({ length: POINTS }, (_, i) => f.fly(i, 0, 0, 100)).filter((part) => part === 1).length;

describe('the globe while a model is downloaded', () => {
  it('is whole, and costs nothing, when nothing is downloaded', () => {
    const f = new Forming(POINTS);
    run(f, 1);
    expect(f.active).toBe(false);
    expect(here(f)).toBe(POINTS);
  });

  it('has the part of its points that has arrived', () => {
    const f = new Forming(POINTS);
    f.scatter();
    f.set({ part: 0.4, unpacking: false });
    run(f, 5);
    expect(here(f)).toBe(Array.from({ length: POINTS }, (_, i) => due(i)).filter((d) => d <= 0.4).length);
    expect(here(f) / POINTS).toBeCloseTo(0.4, 1);
  });

  it('moves smoothly when the download jumps', () => {
    const f = new Forming(1);
    f.scatter();
    f.set({ part: 1, unpacking: false });
    let [x, y] = [NaN, NaN];
    let fastest = 0;
    for (let t = 0; t < 4; t += FRAME) {
      f.step(FRAME, false, 0);
      f.fly(0, 80, 20, 100);
      if (t > 0) fastest = Math.max(fastest, Math.hypot(f.x - x, f.y - y));
      [x, y] = [f.x, f.y];
    }
    expect(fastest).toBeGreaterThan(0.5);
    expect(fastest).toBeLessThan(6);
    expect([x, y]).toEqual([80, 20]);
  });

  it('stays as it is while something is unpacked, and becomes whole at the end', () => {
    const f = new Forming(POINTS);
    f.set({ part: 0.5, unpacking: false });
    run(f, 5);
    const half = here(f);
    f.set({ part: 1, unpacking: true });
    run(f, 5);
    expect(here(f)).toBe(half);
    f.set(null, true);
    f.step(0.5, false, 0);
    expect(f.breath).toBeGreaterThan(0);
    run(f, 5);
    expect([here(f), f.active, f.breath]).toEqual([POINTS, false, expect.closeTo(0)]);
  });

  it('does not glow when the download failed', () => {
    const f = new Forming(POINTS);
    f.set({ part: 0.5, unpacking: false });
    run(f, 1);
    f.set(null);
    f.step(0.5, false, 0);
    expect(f.breath).toBeCloseTo(0);
  });

  it('shows how far it is without motion, when the system asks for less', () => {
    const f = new Forming(POINTS);
    f.set({ part: 0.4, unpacking: false });
    f.step(FRAME, true, 0);
    expect(here(f) / POINTS).toBeCloseTo(0.4, 1);
  });
});

it('a point on its spring arrives without a bounce, also after a long frame', () => {
  for (const dt of [1 / 144, 1 / 60, 0.05]) {
    const o = { x: 0, y: 0, vx: 0, vy: 0 };
    let most = 0;
    for (let t = 0; t < 1.5; t += dt) {
      spring(o, 10, -10, 12, dt);
      most = Math.max(most, o.x);
    }
    expect(most).toBeLessThanOrEqual(10);
    expect(o.x).toBeCloseTo(10, 2);
    expect(o.y).toBeCloseTo(-10, 2);
  }
});

describe('how long a download still takes', () => {
  const after = (seconds: number, perSecond: number, all: number) => {
    const p = new Pace();
    let said: string | null = null;
    for (let s = 0; s <= seconds; s++) said = p.left(s * perSecond, all, s * 1000);
    return said;
  };
  it('is said once it is known', () => {
    expect(after(2, 10, 6000)).toBe(null);
    expect(after(10, 10, 6100)).toBe('about 10 minutes left');
    expect(after(10, 10, 700)).toBe('about a minute left');
    expect(after(10, 10, 200)).toBe('less than a minute left');
    expect(after(10, 10, 72_100)).toBe('about 2 hours left');
  });
  it('follows a connection that gets slower, and says nothing when it stands still', () => {
    const p = new Pace();
    for (let s = 0; s <= 30; s++) p.left(s * 100, 100_000, s * 1000);
    let said: string | null = null;
    for (let s = 31; s <= 60; s++) said = p.left(3000 + (s - 30) * 10, 100_000, s * 1000);
    expect(said).toBe('about 3 hours left');
    for (let s = 61; s <= 90; s++) said = p.left(3300, 100_000, s * 1000);
    expect(said).toBe(null);
  });
  it('starts again with another download', () => {
    const p = new Pace();
    for (let s = 0; s <= 10; s++) p.left(s * 100, 2000, s * 1000);
    expect(p.left(5, 2000, 11_000)).toBe(null);
  });
});

it('says how much of a model is here', () => {
  expect(share(1_540_000_000, 3_349_516_256)).toBe('1.5 of 3.3 GB');
  expect(share(3_340_000_000, 3_349_516_256)).toBe('3.3 of 3.3 GB');
  expect(share(210_900_000, 463_945_051)).toBe('210 of 464 MB');
});
