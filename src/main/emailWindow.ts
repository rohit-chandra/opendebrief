// Between the window and the follow-up email. The window gives only words: which page or app opens is decided here.

import { clipboard, ipcMain, shell } from 'electron';
import { isWay, type About, type Email, type Way } from '../email/email';
import { FollowUp } from './email';

const word = (x: unknown, most: number): string => (typeof x === 'string' ? x.slice(0, most) : '');

export function followUp(o: { on: boolean; way: Way; people(dir: string): Pick<About, 'me' | 'others'>; keep(on: boolean, way: Way): void; changed(): void }): FollowUp {
  const email = new FollowUp({ ...o, windows: process.platform === 'win32', open: (url) => shell.openExternal(url), copy: (text) => clipboard.writeText(text) });
  ipcMain.handle('email-want', (_e, dir: unknown) => typeof dir === 'string' && email.want(dir));
  ipcMain.handle('email-on', (_e, on: unknown) => typeof on === 'boolean' && email.turn(on));
  ipcMain.handle('email-way', (_e, way: unknown) => isWay(way) && email.use(way));
  ipcMain.handle('email-save', (_e, dir: unknown, typed: unknown) => {
    const t = typed as Partial<Email> | null;
    email.save(word(dir, 5000), t && { subject: word(t.subject, 1000), body: word(t.body, 200_000) });
  });
  ipcMain.handle('email-send', (_e, dir: unknown) => email.send(word(dir, 5000)));
  ipcMain.handle('email-copy', (_e, dir: unknown) => email.copy(word(dir, 5000)));
  return email;
}
