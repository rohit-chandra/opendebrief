// A small globe that forms while one of several models is downloaded, with the percentage in front of it, and what to say beside
// it. It is a piece of its own: put `element` where it should be, and call `show` whenever something has changed.

import { el } from './el';
import { Globe } from './globe';
import { Pace } from './pace';

/** what is said and shown for a model that is on its way, and for a moment after */
export interface Loading {
  step: 'download' | 'unpack' | 'ready';
  part: number;
  note: string;
}
/** how long the whole globe stays when a model has arrived, in milliseconds */
const READY = 1800;

/** 1.5 of 3.3 GB, or 210 of 464 MB */
export const share = (bytes: number, all: number) => (all < 1e9 ? `${Math.floor(bytes / 1e6)} of ${Math.round(all / 1e6)} MB` : `${(Math.floor(bytes / 1e8) / 10).toFixed(1)} of ${(all / 1e9).toFixed(1)} GB`);

export class Arriving<T extends string> {
  readonly element = el('div', 'forming', '', el('canvas', '', ''));
  private readonly globe = new Globe(this.element.firstElementChild as HTMLCanvasElement, this.element, true);
  private readonly pace = new Pace();
  /** the model that was on its way the last time, and the one that has just arrived */
  private was: T | null = null;
  private arrived: T | null = null;

  constructor() {
    this.element.role = 'progressbar';
    this.element.tabIndex = -1;
    this.globe.show('live');
  }

  /** What to show for each model, if it is on its way. `again` is called when the whole globe was there long enough. */
  show(models: { id: T; ready: boolean; bytes: number }[], now: { id: T; part: number; unpacking: boolean } | null, again: () => void): (id: T) => Loading | undefined {
    if (this.was && !now && models.find((m) => m.id === this.was)!.ready) {
      const id = (this.arrived = this.was);
      setTimeout(() => {
        if (this.arrived === id) this.arrived = null;
        again();
      }, READY);
    }
    if (now && now.id !== this.was) {
      this.arrived = null;
      this.globe.scatter();
    }
    this.was = now?.id ?? null;
    this.globe.set({ me: 0, them: 0 }, !!now?.unpacking);
    this.globe.load(now && { part: now.part, unpacking: now.unpacking }, !!this.arrived);
    if (!now) return (id) => (id === this.arrived ? { step: 'ready', part: 1, note: 'Ready to use.' } : undefined);
    const { bytes } = models.find((m) => m.id === now.id)!;
    const left = now.unpacking ? null : this.pace.left(now.part * bytes, bytes);
    const note = now.unpacking ? 'Unpacking.' : `${share(now.part * bytes, bytes)}${left ? `, ${left}` : ''}`;
    return (id) => (id === now.id ? { step: now.unpacking ? 'unpack' : 'download', part: now.part, note } : undefined);
  }

  /** for a screen reader */
  say(title: string, now: Loading): void {
    this.element.ariaLabel = `${title}: ${{ download: 'downloading', unpack: 'unpacking', ready: 'ready' }[now.step]}`;
    this.element.ariaValueNow = String(Math.floor(now.part * 100));
  }
}
