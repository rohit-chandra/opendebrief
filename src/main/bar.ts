// The floating recorder: a few dots at the bottom middle of the screen while a meeting is recorded, above every app.
// It never takes the keyboard, and clicks go through it to the app below unless the pointer has come to rest on it.

import { BrowserWindow, screen } from 'electron';
import * as path from 'node:path';
import type { BarState } from '../ui/state';
import { BAR, Hover, inside, place, shape, spotOf, type Box, type Spot } from './barPlace';

export class Bar {
  private win?: BrowserWindow;
  private readonly hover = new Hover();
  private area: Box = { x: 0, y: 0, width: 0, height: 0 };
  private displayId = 0;
  private timer?: NodeJS.Timeout;
  private fast = false;
  /** whether clicks go through now; undefined until it is first set */
  private through?: boolean;
  private grab: { x: number; y: number } | null = null;
  private pinned = false;
  private over = false;
  private cut?: { open: boolean; at: number };
  private last: BarState | null = null;
  shown = false;

  constructor(
    private readonly root: string,
    private spot: Spot,
    private readonly moved: (spot: Spot) => void,
    /** the system won't say where the pointer is (Wayland), so the page says when it is on the dots */
    private readonly blind: boolean,
  ) {
    const again = () => this.shown && !this.grab && this.settle();
    screen.on('display-metrics-changed', again);
    screen.on('display-removed', again);
  }

  /** on the screen that holds `near` */
  show(near: BrowserWindow | undefined): void {
    if (this.shown) return;
    const display = near && !near.isDestroyed() ? screen.getDisplayMatching(near.getNormalBounds()) : screen.getPrimaryDisplay();
    this.displayId = display.id;
    this.shown = true;
    this.pinned = false;
    this.hover.reset();
    const win = this.win ?? this.make();
    this.settle();
    this.over = false;
    this.cut = undefined;
    if (this.blind) this.cutOut();
    else this.passClicks(true);
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
    this.fast = false;
    this.watch();
    this.send();
  }

  hide(): void {
    this.shown = false;
    this.grab = null;
    clearInterval(this.timer);
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }

  /** the buttons stay out until it is closed: something needs to be read */
  pin(): void {
    this.pinned = true;
    this.hover.reset(true);
    this.send();
  }

  /** they go in again, unless the pointer is on them */
  unpin(): void {
    this.pinned = false;
  }

  update(s: Omit<BarState, 'open'>): void {
    this.last = { ...s, open: this.hover.open };
    if (this.shown) this.send();
  }

  /** from the page, see `blind` */
  pointer(on: boolean): void {
    this.over = on;
  }

  /** The pointer is pressed on it: it follows until `drop`. at: where on the window it was pressed; on a busy computer the pointer
   * has already moved on by the time this is called. */
  drag(at: { x: number; y: number }): void {
    // a press only reaches the page while clicks are let in, and on a busy computer the news of it can come after this has closed again
    if (this.shown && this.win && (!this.blind || this.hover.open)) this.grab = at;
  }

  drop(): void {
    if (!this.grab || !this.win) return;
    // the last bit of the way, since it last looked
    this.look();
    this.grab = null;
    const at = this.win.getBounds();
    const display = screen.getDisplayMatching(at);
    this.displayId = display.id;
    this.area = display.workArea;
    this.spot = spotOf(this.area, place(this.area, { x: (at.x + BAR.width / 2 - this.area.x) / this.area.width, y: (at.y + BAR.height - this.area.y) / this.area.height }));
    this.settle();
    this.moved(this.spot);
  }

  destroy(): void {
    clearInterval(this.timer);
    this.shown = false;
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
  }

  private make(): BrowserWindow {
    const win = new BrowserWindow({
      ...BAR,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      thickFrame: false,
      roundedCorners: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      // a Mac panel doesn't bring the app forward when it is clicked; a Linux notification never gets the keyboard
      ...(process.platform === 'darwin' ? { type: 'panel' } : process.platform === 'linux' ? { type: 'notification' } : {}),
      title: 'OpenDebrief recorder',
      webPreferences: { preload: path.join(this.root, 'dist', 'preload.js'), contextIsolation: true, sandbox: true },
    });
    // above apps in full screen too, and on every desktop
    if (process.platform !== 'win32') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('did-finish-load', () => this.send());
    void win.loadFile(path.join(this.root, 'ui', 'bar.html'));
    this.win = win;
    return win;
  }

  private settle(): void {
    const display = screen.getAllDisplays().find((d) => d.id === this.displayId) ?? screen.getPrimaryDisplay();
    this.displayId = display.id;
    this.area = display.workArea;
    this.win?.setBounds(place(this.area, this.spot));
  }

  /** The system tells a click-through window little about the pointer, so its position is asked for instead. */
  private watch(): void {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.look(), this.fast ? 16 : 60);
  }

  private look(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    if (this.grab) {
      this.win.setBounds({ x: p.x - this.grab.x, y: p.y - this.grab.y, ...BAR });
      return;
    }
    const at = this.win.getBounds();
    const was = this.hover.open;
    const open = this.pinned || this.hover.update(this.blind ? this.over : inside(shape(at, was), p), Date.now());
    if (open !== was) this.send();
    // the corners and the shadow around the buttons are never in the way
    if (this.blind) this.cutOut();
    else this.passClicks(!(open && inside(shape(at, true), p)));
    if (open !== this.fast) {
      this.fast = open;
      this.watch();
    }
  }

  /**
   * Without the pointer's position, clicks can't be let through the dots: the window is cut down to what it shows
   * instead, so everything around the dots or the buttons stays free.
   */
  private cutOut(): void {
    const open = this.hover.open;
    if (this.cut?.open !== open) this.cut = { open, at: this.cut ? Date.now() : 0 };
    // it closes with a movement, which is let finish first
    if (!open && Date.now() - this.cut.at < 260) return;
    if (this.cut.at < 0) return;
    this.cut.at = -1;
    this.win?.setShape([shape({ x: 0, y: 0, ...BAR }, open)]);
  }

  private passClicks(through: boolean): void {
    if (through === this.through) return;
    this.through = through;
    this.win?.setIgnoreMouseEvents(through);
  }

  private send(): void {
    if (this.last && this.win && !this.win.isDestroyed()) this.win.webContents.send('bar', { ...this.last, open: this.hover.open });
  }
}
