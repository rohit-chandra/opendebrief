import { expect, it } from 'vitest';
import { ball, loudness, radius } from '../src/ui/globe';

it('spreads the points evenly over the whole ball', () => {
  const points = ball(2000);
  for (const [x, y, z] of points) expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9);
  for (const axis of [0, 1, 2]) expect(points.reduce((sum, p) => sum + p[axis]!, 0) / points.length).toBeCloseTo(0, 2);
});

it('fits its space, and steps aside when there is none', () => {
  expect(radius(700, 260)).toBeLessThan(130);
  expect(radius(700, 2000)).toBe(150);
  expect(radius(400, 40)).toBe(0);
});

it('answers to speech, not to the hiss of an empty room', () => {
  expect(loudness(0.01)).toBe(0);
  expect(loudness(0.1)).toBeGreaterThan(0.3);
  expect(loudness(1)).toBe(1);
});
