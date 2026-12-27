// A card at the bottom middle of the screen, shortly before a meeting. It is a window of the app and not a message of the system,
// because Windows shows those only for apps that were installed. It never takes the keyboard, and goes away by itself.

import { BrowserWindow, screen } from 'electron';
import * as path from 'node:path';
import type { Brief } from '../brief/brief';

const SIZE = { width: 400, height: 142 };
const STAY_MS = 25_000;

export class Nudge {
  private win?: BrowserWindow;
  private timer?: NodeJS.Timeout;
  private shown: Brief | null = null;

  constructor(private readonly root: string) {}

  /** the meeting it is about, while it is on the screen */
  get about(): string | null {
    return this.shown?.id ?? null;
  }

  show(brief: Brief, near: BrowserWindow | undefined): void {
    this.shown = brief;
    const win = (this.win ??= this.make());
    const { workArea: a } = near && !near.isDestroyed() ? screen.getDisplayMatching(near.getNormalBounds()) : screen.getPrimaryDisplay();
    win.setBounds({ x: Math.round(a.x + (a.width - SIZE.width) / 2), y: a.y + a.height - SIZE.height - 8, ...SIZE });
    this.send();
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
    this.stay(false);
  }
  /** the pointer is on it, so somebody is reading */
  stay(on: boolean): void {
    clearTimeout(this.timer);
    if (!on && this.shown) this.timer = setTimeout(() => this.hide(), STAY_MS);
  }
  hide(): void {
    clearTimeout(this.timer);
    this.shown = null;
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }
  destroy(): void {
    clearTimeout(this.timer);
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
  }

  private send(): void {
    if (this.shown && this.win && !this.win.isDestroyed()) this.win.webContents.send('nudge', this.shown);
  }

  private make(): BrowserWindow {
    const win = new BrowserWindow({
      ...SIZE,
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
      ...(process.platform === 'darwin' ? { type: 'panel' } : process.platform === 'linux' ? { type: 'notification' } : {}),
      title: 'OpenDebrief next meeting',
      webPreferences: { preload: path.join(this.root, 'dist', 'preload.js'), contextIsolation: true, sandbox: true },
    });
    if (process.platform !== 'win32') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('did-finish-load', () => this.send());
    void win.loadFile(path.join(this.root, 'ui', 'nudge.html'));
    return win;
  }
}
