// Opening the app when the user logs in. The system keeps the list of what opens then, and people change it there too (Task Manager,
// System Settings, GNOME Tweaks), so nothing is saved here: the switch in the window shows what the system says.

import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { app } from 'electron';
import { autostart, moved, opens } from './autostart';
import { os } from './system';

/** the system starts the app with this. A Mac can't pass it on, and says it in its own way */
const AT_LOGIN = '--at-login';
const NAME = 'OpenDebrief';

/** what the system has to start; from the source code, Electron needs to be told where the app is */
const args = () => [...(app.isPackaged ? [] : [app.getAppPath()]), AT_LOGIN];
const run = () => ({ path: process.execPath, args: args() });
/** where Linux desktops look (freedesktop.org's autostart specification) */
const entry = () => path.join(process.env.XDG_CONFIG_HOME || path.join(app.getPath('home'), '.config'), 'autostart', 'opendebrief.desktop');
const read = () => {
  try {
    return readFileSync(entry(), 'utf8');
  } catch {
    return null;
  }
};

export const byLogin = (argv: readonly string[]): boolean => argv.includes(AT_LOGIN);
/** this start was the system's, not the user's. Only once the app is ready */
export const openedAtLogin = (): boolean => byLogin(process.argv) || (os === 'mac' && app.getLoginItemSettings().wasOpenedAtLogin);

export function opensAtLogin(): boolean {
  if (os === 'linux') return opens(read());
  if (os === 'mac') return app.getLoginItemSettings().status === 'enabled';
  return app.getLoginItemSettings(run()).executableWillLaunchAtLogin;
}

/** Throws, in words for the user, when the system doesn't let it. */
export function openAtLogin(on: boolean): void {
  if (os === 'linux') {
    if (!on) return rmSync(entry(), { force: true });
    mkdirSync(path.dirname(entry()), { recursive: true });
    return writeFileSync(entry(), autostart([process.execPath, ...args()]));
  }
  // a Mac would remember the disk image, or the hidden place it runs a downloaded app from, and both are gone at the next start
  if (on && os === 'mac' && /^\/Volumes\/|\/AppTranslocation\//.test(process.execPath)) throw new Error('Move OpenDebrief to your Applications folder and open it from there. Then it can open when your computer starts.');
  app.setLoginItemSettings({ openAtLogin: on, ...(os === 'windows' ? { ...run(), name: NAME } : {}) });
  if (opensAtLogin() === on) return;
  if (os === 'mac' && on) throw new Error('Your Mac asks you to allow this: open System Settings, General, Login Items & Extensions, and turn on OpenDebrief.');
  throw new Error(`This could not be turned ${on ? 'on' : 'off'}. Your company may manage which apps open when the computer starts.`);
}

/** The app may be in another folder than last time, for example after a new download. A Mac follows it by itself. */
export function followMove(): void {
  if (!app.isPackaged) return;
  if (os === 'linux') {
    const was = read();
    const now = was && moved(was, [process.execPath, ...args()]);
    if (now && now !== was) writeFileSync(entry(), now);
  }
  if (os !== 'windows') return;
  // Electron finds an entry only by the program it starts, and would switch one on again that was turned off in Task Manager
  const key = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', NAME];
  const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
  execFile(reg, ['query', ...key], { windowsHide: true }, (none) => {
    if (!none) execFile(reg, ['add', ...key, '/t', 'REG_SZ', '/d', `"${process.execPath}" ${AT_LOGIN}`, '/f'], { windowsHide: true }, () => {});
  });
}
