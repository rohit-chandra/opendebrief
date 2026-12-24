import { app, BrowserWindow, ipcMain, net, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { DOWNLOAD_BYTES, install, isInstalled, modelPaths, type Fetch } from '../model/install';
import type { AppState } from '../ui/state';
import { Engine } from './engineProcess';
import { Session } from './session';

const root = path.join(__dirname, '..');
// tests point these somewhere else
const data = process.env.OPENDEBRIEF_DATA ?? path.join(app.getPath('appData'), 'OpenDebrief');
app.setPath('userData', data);
const models = process.env.OPENDEBRIEF_MODELS ?? path.join(data, 'models');
/** where meetings are saved, in order of preference: Documents, the user's own folder, the app's data */
function places(): string[] {
  const set = process.env.OPENDEBRIEF_MEETINGS;
  let first = set;
  try {
    first ??= path.join(app.getPath('documents'), 'OpenDebrief');
  } catch {
    /* Windows has no Documents folder on record */
  }
  return [...(first ? [first] : []), ...(set ? [] : [path.join(app.getPath('home'), 'OpenDebrief')]), path.join(data, 'meetings')];
}
const bin = process.env.OPENDEBRIEF_BIN ?? path.join(root, 'bin');
const exe = (name: string) => path.join(bin, process.platform === 'win32' ? `${name}.exe` : name);

const settingsFile = path.join(data, 'settings.json');
const settings: { name: string } = (() => {
  try {
    const s = JSON.parse(readFileSync(settingsFile, 'utf8')) as { name?: unknown };
    return { name: typeof s.name === 'string' ? s.name : '' };
  } catch {
    return { name: '' };
  }
})();

let win: BrowserWindow | undefined;
let session: Session | undefined;
let engine: Engine | undefined;
const state: AppState = { phase: isInstalled(models) ? 'idle' : 'setup', progress: null, error: null, name: settings.name, folder: null, meeting: null };

let queued = false;
/** at most ten updates a second reach the window */
function show(): void {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    state.meeting = session?.state ?? null;
    state.folder = session?.dir ?? null;
    if (win && !win.isDestroyed()) win.webContents.send('state', state);
  }, 100);
}

const words = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  return /net::|fetch failed|ENOTFOUND|ECONN/.test(m) ? 'The download server could not be reached. Check your connection, or ask IT to allow github.com and release-assets.githubusercontent.com.' : m;
};

async function setup(): Promise<void> {
  if (state.phase !== 'setup' || state.progress) return;
  state.error = null;
  state.progress = { step: 'download', part: 0 };
  show();
  try {
    await install(models, {
      // Electron's own network, so the company's proxy and certificates apply
      fetch: ((url, init) => net.fetch(url, init)) as Fetch,
      extractScript: path.join(__dirname, 'extract.js'),
      onProgress: (p) => {
        state.progress = p.step === 'download' ? { step: 'download', part: p.bytes / DOWNLOAD_BYTES } : { step: 'unpack', part: 1 };
        show();
      },
    });
    state.phase = 'idle';
  } catch (e) {
    state.error = words(e);
  }
  state.progress = null;
  show();
}

async function start(): Promise<void> {
  if (state.phase !== 'idle') return;
  state.phase = 'starting';
  state.error = null;
  show();
  try {
    for (const f of [exe('opendebrief-audio'), exe('opendebrief-callwindow')]) if (!existsSync(f)) throw new Error(`${path.basename(f)} is missing. Security software may have removed it. Unzip the app again.`);
    engine ??= new Engine(path.join(__dirname, 'engine.js'), modelPaths(models));
    await engine.load();
    session = new Session(places(), { audio: exe('opendebrief-audio'), callWindow: exe('opendebrief-callwindow') }, engine, settings.name ? [settings.name] : [], show, (why) => {
      state.error = why;
      void stop();
    });
    await session.start();
    state.phase = 'recording';
  } catch (e) {
    state.phase = 'idle';
    state.error = words(e);
  }
  show();
}

async function stop(): Promise<void> {
  if (state.phase !== 'recording') return;
  state.phase = 'stopping';
  show();
  await session?.stop();
  state.phase = 'idle';
  show();
}

ipcMain.handle('ready', () => show());
ipcMain.handle('setup', () => setup());
ipcMain.handle('start', () => start());
ipcMain.handle('stop', () => stop());
ipcMain.handle('open', () => session && shell.openPath(session.dir));
ipcMain.handle('name', (_e, name: unknown) => {
  if (typeof name !== 'string') return;
  state.name = settings.name = name.trim().slice(0, 100);
  mkdirSync(data, { recursive: true });
  writeFileSync(settingsFile, JSON.stringify(settings));
});

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  win?.restore();
  win?.focus();
});
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 760,
    height: 720,
    minWidth: 480,
    minHeight: 420,
    title: 'OpenDebrief',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    // the recording is finished and saved first
    if (state.phase !== 'recording' && state.phase !== 'stopping') return;
    e.preventDefault();
    void stop().then(() => win?.close());
  });
  void win.loadFile(path.join(root, 'ui', 'index.html'));
});
app.on('window-all-closed', () => {
  engine?.close();
  app.quit();
});
