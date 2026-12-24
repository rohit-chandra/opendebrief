// Where the floating recorder sits. Its window is a fixed box that lets clicks through; only a part of it ever takes them.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Where the user dragged it: its middle and its bottom as parts of the work area, so it fits any screen. Null is the bottom middle. */
export type Spot = { x: number; y: number } | null;

export const BAR = { width: 328, height: 76 };
/** at rest: only dots, thin enough to stay under the buttons that Meet and Zoom keep at the bottom of their windows */
const REST = { width: 64, height: 16, bottom: 4 };
/** with its buttons */
const OPEN = { width: 296, height: 48, bottom: 10 };
/** let go this close to the bottom middle, it goes back there */
const SNAP = 28;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function place(area: Box, spot: Spot): Box {
  const x = spot ? area.x + spot.x * area.width - BAR.width / 2 : area.x + (area.width - BAR.width) / 2;
  const y = spot ? area.y + spot.y * area.height - BAR.height : area.y + area.height - BAR.height;
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - BAR.width)),
    y: Math.round(clamp(y, area.y, area.y + area.height - BAR.height)),
    ...BAR,
  };
}

export function spotOf(area: Box, at: Box): Spot {
  const middle = at.x + BAR.width / 2;
  const bottom = at.y + BAR.height;
  if (Math.abs(middle - (area.x + area.width / 2)) < SNAP && area.y + area.height - bottom < SNAP) return null;
  return { x: (middle - area.x) / area.width, y: (bottom - area.y) / area.height };
}

/** the part of the screen the visible shape covers */
export function shape(at: Box, open: boolean): Box {
  const s = open ? OPEN : REST;
  return { x: at.x + (at.width - s.width) / 2, y: at.y + at.height - s.bottom - s.height, width: s.width, height: s.height };
}

export const inside = (b: Box, p: { x: number; y: number }): boolean => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;

/** the pointer has to rest on the dots this long before they turn into buttons, so a click on the way past reaches the app below */
export const DWELL_MS = 300;
/** and the buttons stay this long after it leaves */
export const LINGER_MS = 350;

/** Decides whether the buttons are out, from where the pointer is. */
export class Hover {
  open = false;
  private since: number | null = null;

  /** `on`: the pointer is on the shape that is showing now */
  update(on: boolean, now: number): boolean {
    if (on === this.open) this.since = null;
    else {
      this.since ??= now;
      if (now - this.since >= (this.open ? LINGER_MS : DWELL_MS)) {
        this.open = on;
        this.since = null;
      }
    }
    return this.open;
  }

  reset(open = false): void {
    this.open = open;
    this.since = null;
  }
}
