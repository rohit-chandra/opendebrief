// Reads the sound of files through the hidden window in src/reader. One window for each job, gone when it is over.

import { BrowserWindow } from 'electron';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { ReaderJob } from '../reader/job';

/** the window asks for this much at once at most */
const MOST = 64 << 20;

export interface Reading {
  /** resolves when all of it was read; rejects when it can't be, or after `stop` */
  done: Promise<void>;
  stop(): void;
}

interface On {
  opened?(files: number[], seconds: number): void;
  picture?(loud: number[]): void;
  /** the next piece comes once this resolves */
  sound?(file: number, ms: number, samples: Float32Array): Promise<void>;
}

/** keep: the file that gets the sound as Ogg Opus */
export function readSound(files: string[], o: { bars?: number; keep?: string } & On): Reading {
  let win: BrowserWindow | undefined;
  let stopped = false;
  let end!: (why?: Error) => void;
  const over = new Promise<void>((resolve, reject) => (end = (why) => (why ? reject(why) : resolve())));
  const run = async () => {
    const open: fs.FileHandle[] = [];
    let out: fs.FileHandle | undefined;
    try {
      for (const f of files) open.push(await fs.open(f));
      if (o.keep) out = await fs.open(o.keep, 'w');
      const sizes = await Promise.all(open.map(async (h) => ({ size: (await h.stat()).size })));
      if (stopped) return;
      win = new BrowserWindow({ show: false, title: 'OpenDebrief reader', webPreferences: { preload: path.join(__dirname, 'readerPreload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false } });
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      win.webContents.on('render-process-gone', (_e, d) => end(new Error(`The reader stopped (${d.reason}).`)));
      const { ipc } = win.webContents;
      ipc.handle('ready', () => win?.webContents.send('job', { files: sizes, bars: o.bars ?? 0, keep: !!out } satisfies ReaderJob));
      ipc.handle('read', async (_e, file: number, start: number, stop: number) => {
        const length = Math.min(stop - start, MOST);
        const { buffer, bytesRead } = await open[file].read(Buffer.alloc(length), 0, length, start);
        return new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead);
      });
      ipc.handle('opened', (_e, which: number[], seconds: number) => o.opened?.(which, seconds));
      ipc.handle('picture', (_e, loud: number[]) => o.picture?.(loud));
      ipc.handle('sound', (_e, file: number, ms: number, samples: Float32Array) => o.sound?.(file, ms, samples));
      ipc.handle('write', async (_e, position: number, data: Uint8Array) => {
        await out?.write(data, 0, data.length, position);
      });
      ipc.handle('done', () => end());
      ipc.handle('failed', (_e, why: unknown) => end(new Error(String(why))));
      await win.loadFile(path.join(__dirname, '..', 'ui', 'reader.html'));
      await over;
    } finally {
      if (win && !win.isDestroyed()) win.destroy();
      for (const h of [...open, ...(out ? [out] : [])]) await h.close().catch(() => {});
    }
  };
  const stop = () => {
    stopped = true;
    end(new Error('stopped'));
  };
  const done = run().then(() => {
    if (stopped) throw new Error('stopped');
  });
  // whoever waits for `done` hears of it there
  over.catch(() => {});
  return { done, stop };
}
