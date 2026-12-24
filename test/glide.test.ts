import { expect, it } from 'vitest';
import { Glide } from '../src/ui/voices';

const run = (hz: number, sec: number, to: number, g = new Glide()) => {
  const all: number[] = [];
  for (let i = 0; i < Math.round(hz * sec); i++) all.push(g.step(to, 1 / hz));
  return all;
};

it('moves the same on a slow and a fast screen', () => {
  for (const sec of [0.1, 0.3, 1]) expect(run(30, sec, 1).at(-1)).toBeCloseTo(run(60, sec, 1).at(-1)!, 6);
});

it('rises quickly, settles slowly and never shoots past', () => {
  const g = new Glide();
  const up = run(60, 0.5, 1, g);
  expect(up.at(-1)).toBeGreaterThan(0.95);
  const down = run(60, 0.5, 0, g);
  expect(down.at(-1)).toBeGreaterThan(0.2);
  run(60, 3, 0, g);
  expect(g.at).toBeLessThan(0.001);
  expect(Math.max(...up, ...down)).toBeLessThan(1.001);
  expect(Math.min(...down)).toBeGreaterThanOrEqual(0);
});

it('has no kink when the level jumps: the speed changes a little at a time', () => {
  const g = new Glide();
  const at = [0.2, 0.9, 0.3, 0.7, 0].flatMap((to) => run(60, 0.1, to, g));
  const speed = at.map((x, i) => x - (at[i - 1] ?? 0));
  const jolt = speed.slice(1).map((s, i) => Math.abs(s - speed[i]));
  expect(Math.max(...jolt)).toBeLessThan(0.04);
});
