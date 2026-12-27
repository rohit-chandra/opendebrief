// Between the windows and the calendar. A window can only name meetings and tasks that a brief has shown it.

import { ipcMain, net, shell, type BrowserWindow } from 'electron';
import type { Brief } from '../brief/brief';
import { MICROSOFT, MICROSOFT_CLIENT } from '../calendar/microsoft';
import { CalendarAccount } from './calendar';
import type { PastMeeting } from './history';
import { Nudge } from './nudge';
import { safe } from './safe';

interface Around {
  data: string;
  root: string;
  window(): BrowserWindow | undefined;
  raise(): void;
  changed(): void;
  myName(): string;
  meetings(): Promise<PastMeeting[]>;
  free(): boolean;
}

export function calendarAccount(o: Around): { account: CalendarAccount; hush(): void; close(): void } {
  // tests put a made-up Microsoft here
  const test = process.env.OPENDEBRIEF_MICROSOFT;
  const nudge = new Nudge(o.root);
  const account = new CalendarAccount({
    data: o.data,
    // a company can use its own registration, which its IT controls
    client: process.env.OPENDEBRIEF_MICROSOFT_CLIENT ?? MICROSOFT_CLIENT,
    places: test ? { login: `${test}/common/oauth2/v2.0`, graph: `${test}/v1.0` } : MICROSOFT,
    test: !!test,
    // Electron's own network, so the company's proxy and certificates apply
    fetch: (url, init) => net.fetch(url, init),
    safe,
    open: (url) => {
      if (/^https:\/\//.test(url) || (test && url.startsWith(`${test}/`))) void shell.openExternal(url);
    },
    raise: o.raise,
    changed: o.changed,
    myName: o.myName,
    meetings: o.meetings,
    free: o.free,
    tell: (brief: Brief) => {
      const win = o.window();
      // whoever looks at the app sees its card there
      if (!win?.isFocused()) nudge.show(brief, win);
    },
  });
  ipcMain.handle('calendar', (_e, what: unknown, value: unknown) => {
    if (what === 'signIn') return account.signIn();
    if (what === 'page') return account.openAgain();
    if (what === 'cancel') return account.cancel();
    if (what === 'link' && typeof value === 'string') return account.connect(value.slice(0, 4000));
    if (what === 'off') return account.off();
    if (what === 'tell' && typeof value === 'boolean') return account.tell(value);
    if (what === 'look') return account.look();
    if (what === 'done') {
      const { dir, task, done } = (value ?? {}) as { dir?: unknown; task?: unknown; done?: unknown };
      return account.done(dir, task, done === true);
    }
  });
  ipcMain.handle('nudge', (_e, what: unknown) => {
    if (what === 'stay' || what === 'go') return nudge.stay(what === 'stay');
    const id = nudge.about;
    nudge.hide();
    if (what !== 'open' || !id) return;
    o.raise();
    o.window()?.webContents.send('brief', id);
  });
  return { account, hush: () => nudge.hide(), close: () => (account.close(), nudge.destroy()) };
}
