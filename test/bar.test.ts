import { expect, it } from 'vitest';
import { BAR, DWELL_MS, Hover, inside, LINGER_MS, place, shape, spotOf } from '../src/main/barPlace';

// a 1920x1080 screen to the right of another, with a 48 px taskbar
const area = { x: 1280, y: 0, width: 1920, height: 1032 };

it('sits at the bottom middle, just above the taskbar', () => {
  const rest = shape(place(area, null), false);
  expect(rest.x + rest.width / 2).toBe(1280 + 960);
  expect(rest.y + rest.height).toBe(1032 - 4);
  // Meet keeps 16 px free under its buttons
  expect(1032 - rest.y).toBeLessThanOrEqual(20);
});

it('stays where it was dragged, on any screen, and never leaves the screen', () => {
  const at = { x: 1400, y: 300, ...BAR };
  const spot = spotOf(area, at);
  expect(place(area, spot)).toEqual(at);
  for (const small of [{ x: 0, y: 0, width: 1024, height: 600 }, { x: -800, y: 200, width: 800, height: 560 }])
    for (const s of [spot, { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 9, y: -4 }]) {
      const b = place(small, s);
      expect(b.x).toBeGreaterThanOrEqual(small.x);
      expect(b.y).toBeGreaterThanOrEqual(small.y);
      expect(b.x + b.width).toBeLessThanOrEqual(small.x + small.width);
      expect(b.y + b.height).toBeLessThanOrEqual(small.y + small.height);
    }
});

it('goes back to the bottom middle when it is dropped near it', () => {
  const home = place(area, null);
  expect(spotOf(area, { ...home, x: home.x + 20, y: home.y - 15 })).toBeNull();
  expect(spotOf(area, { ...home, x: home.x + 60 })).not.toBeNull();
});

it('opens only when the pointer rests on it, and closes a moment after it leaves', () => {
  const h = new Hover();
  expect(h.update(true, 0)).toBe(false);
  expect(h.update(true, DWELL_MS - 1)).toBe(false);
  // on its way past
  expect(h.update(false, DWELL_MS)).toBe(false);
  expect(h.update(true, 1000)).toBe(false);
  expect(h.update(true, 1000 + DWELL_MS)).toBe(true);
  expect(h.update(false, 2000)).toBe(true);
  expect(h.update(true, 2100)).toBe(true);
  expect(h.update(false, 3000)).toBe(true);
  expect(h.update(false, 3000 + LINGER_MS)).toBe(false);
});

it('the pointer that opened it is on the handle, not on a button', () => {
  const at = place(area, null);
  const rest = shape(at, false);
  const open = shape(at, true);
  const handle = { ...open, x: open.x + 88, width: open.width - 176 };
  for (const p of [{ x: rest.x, y: rest.y }, { x: rest.x + rest.width - 1, y: rest.y }]) expect(inside(handle, p)).toBe(true);
});
