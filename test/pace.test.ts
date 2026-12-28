import { expect, it } from 'vitest';
import { Pace } from '../src/engine/pace';

/** Sound arrives in real time from `startMs` of waiting on, and is worked off at `speed`. Returns when it was found too slow, in seconds. */
function call(speed: number, startMs = 0, seconds = 120): number | null {
  const pace = new Pace();
  let atMs = 0;
  for (let nowMs = startMs; nowMs < seconds * 1000; nowMs += 100) {
    atMs = Math.min(nowMs, atMs + 100 * speed);
    if (pace.tooSlow(nowMs, nowMs - atMs, atMs)) return nowMs / 1000;
  }
  return null;
}

it('a computer that falls behind is noticed within half a minute', () => {
  expect(call(0.4)).toBeLessThan(30);
  expect(call(0.4)).toBeGreaterThan(10);
});

it('one that keeps up, or catches up soon after a slow start, is left alone', () => {
  expect(call(1.5)).toBeNull();
  expect(call(3, 20_000)).toBeNull();
});

it('one that would take most of the call to catch up is too slow as well', () => {
  expect(call(1.1, 20_000)).toBeLessThan(32);
});

it('a computer that was asleep is not slow', () => {
  const pace = new Pace();
  expect(pace.tooSlow(3_600_000, 3_600_000, 0)).toBe(false);
  for (let ms = 100; ms < 20_000; ms += 100) expect(pace.tooSlow(3_600_000 + ms, 50, ms)).toBe(false);
});
