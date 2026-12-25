// Between the window and the Jira account. The window is not trusted with addresses or keys: it can only pick from what it was shown.

import { ipcMain, net, safeStorage, shell } from 'electron';
import type { Board, Person, Project } from '../jira/jira';
import { JIRA_SERVER, JiraAccount, type Draft, type Meeting } from './jira';

const word = (x: unknown): string => (typeof x === 'string' ? x.slice(0, 1000) : '');

/** Encrypted by the system: DPAPI on Windows, the Keychain on a Mac, the desktop's keyring on Linux. Without a keyring Linux has only a fixed key, which protects nothing. */
const real = () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
const safe = {
  lock: (text: string) => (real() ? safeStorage.encryptString(text).toString('base64') : null),
  open: (locked: string) => (real() ? safeStorage.decryptString(Buffer.from(locked, 'base64')) : null),
};

export function jiraAccount(o: { data: string; raise(): void; changed(): void; meeting(): Meeting | null }): JiraAccount {
  const browse = (url: string) => {
    if (/^https:\/\//.test(url) || (process.env.OPENDEBRIEF_JIRA && url.startsWith('http://127.0.0.1:'))) void shell.openExternal(url);
  };
  const jira = new JiraAccount({
    data: o.data,
    // tests put a made-up Atlassian here
    server: process.env.OPENDEBRIEF_JIRA ?? JIRA_SERVER,
    // Electron's own network, so the company's proxy and certificates apply
    fetch: (url, init) => net.fetch(url, init),
    safe,
    open: browse,
    raise: o.raise,
    changed: o.changed,
  });
  ipcMain.handle('jira', (_e, what: unknown) => {
    if (what === 'load') return jira.load();
    if (what === 'signIn') return jira.signIn();
    if (what === 'page') return jira.openAgain();
    if (what === 'cancel') return jira.cancel();
    if (what === 'signOut') return jira.signOut();
  });
  ipcMain.handle('jira-set', (_e, what: unknown, value: unknown) => {
    if (what === 'site') return jira.site(value);
    if (what === 'type') return jira.type(value);
    if (what === 'sprint') return jira.sprint(value);
    if (what === 'board') {
      const b = value as Partial<Board> | null;
      return jira.board(b && Number.isSafeInteger(b.id) && word(b.name) ? { id: b.id!, name: word(b.name) } : null);
    }
    const p = value as Partial<Project> | null;
    if (what === 'project' && word(p?.key)) return jira.project({ key: word(p!.key), name: word(p!.name) });
  });
  ipcMain.handle('jira-projects', (_e, search: unknown): Promise<Project[]> => jira.projects(word(search)));
  ipcMain.handle('jira-boards', (_e, search: unknown): Promise<Board[]> => jira.boards(word(search)));
  ipcMain.handle('jira-people', (_e, search: unknown): Promise<Person[]> => jira.people(word(search)));
  ipcMain.handle('jira-match', (_e, names: unknown) => jira.match(Array.isArray(names) ? names.slice(0, 50).map(word).filter(Boolean) : []));
  ipcMain.handle('jira-create', (_e, dir: unknown, order: unknown) => {
    const meeting = o.meeting();
    const { drafts, quote } = (order ?? {}) as { drafts?: Partial<Draft>[]; quote?: unknown };
    if (!meeting || meeting.dir !== dir || !Array.isArray(drafts)) return;
    const checked = drafts.map((d) => ({ task: Number(d.task), title: word(d.title), assignee: word(d.assignee) || null, due: /^\d{4}-\d\d-\d\d$/.test(word(d.due)) ? word(d.due) : null }));
    return jira.create(meeting, { drafts: checked, quote: quote === true });
  });
  ipcMain.handle('jira-open', (_e, task: unknown) => {
    const url = jira.state.tickets[task as number]?.url;
    if (url) browse(url);
  });
  return jira;
}
