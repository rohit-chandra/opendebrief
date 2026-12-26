// Whether a reading of a call app's window shows a call that the user has joined. The screen before a call holds the
// microphone too, and so does the page after it for a moment, so the window has to have the button that leaves the call.
//
// How somebody signed in (a private account, or a company's through single sign-on) makes no difference here: the app is
// told by its program, and the call by its own controls, never by an address, an account or a sign-in page.

import { readCall, type AxNode, type AxWindow, type CallKind } from './parse';
import { CALL_APPS, type WatchLine } from './tracker';

/**
 * call: in a call. maybe: a call's controls, but none that leaves it, as before joining or in a small window.
 * left: the app's page is in sight, and there is no call in it. none: no window of the app can be a call.
 * hidden: the call's window is minimised or on another desktop. closed: the app isn't running. unknown: it can't be read.
 */
export type View = 'call' | 'maybe' | 'left' | 'none' | 'hidden' | 'closed' | 'unknown';

/** Meet's and Teams' button, as it is named in Meet's languages. Teams' also has an id that is the same in every language. */
const LEAVE = new Set([
  'leave', 'leave call', 'leave meeting', 'hang up', 'end call',
  'anruf verlassen', 'verlassen', "quitter l'appel", 'quitter', 'salir de la llamada', 'abandonar la llamada', 'salir', 'abandona la trucada',
  'sair da chamada', 'sair', 'abbandona chiamata', 'abbandona la chiamata', 'abbandona', 'gesprek verlaten', 'verlaten',
  'lämna samtalet', 'lämna', 'forlad opkaldet', 'forlat samtalen', 'poistu puhelusta', 'opuść rozmowę', 'opustit hovor', 'aramadan ayrıl',
  'покинуть видеовстречу', 'покинути дзвінок', '通話から退出', '退出', '退出通话', '退出通話', '통화에서 나가기', 'कॉल छोड़ें', 'keluar dari panggilan',
]);
const BUTTON = new Set(['button', 'push button', 'toggle button', 'menu item', 'AXButton', 'AXMenuItem', 'AXCheckBox', 'AXPopUpButton', 'split button']);
/** "Leave (Ctrl+Shift+H)" is "leave" */
const label = (s: string) => s.normalize('NFKC').replace(/[’‘]/g, "'").replace(/\s*\([^)]*\)\s*$/, '').trim().toLocaleLowerCase('en');

const some = (n: AxNode, is: (n: AxNode) => boolean): boolean => is(n) || (n.k ?? []).some((k) => some(k, is));
const leaves = (n: AxNode) => n.i === 'hangup-button' || (BUTTON.has(n.r) && [n.d, n.t].some((x) => !!x && LEAVE.has(label(x))));

const isTeams = (w: AxWindow) => /\bMicrosoft Teams\b/i.test(w.title ?? '');
export const kindOf = (app: string, windows: readonly AxWindow[]): CallKind | null => {
  const kind = CALL_APPS[app]?.kind ?? null;
  return kind === 'meet' && windows.some(isTeams) ? 'teams' : kind;
};

export function viewOf(l: WatchLine): View {
  if (!l.app || !l.windows) {
    if (l.hidden) return 'hidden';
    if (l.error === 'not-running') return 'closed';
    return l.error?.startsWith('no-call-window') ? 'none' : 'unknown';
  }
  const kind = kindOf(l.app, l.windows);
  if (!kind) return 'unknown';
  // the reader sends only Zoom's meeting window, never its home window
  if (kind === 'zoom') return l.windows.length ? 'call' : 'none';
  if (l.windows.some((w) => some(w.tree, leaves))) return 'call';
  // Teams' windows are sent only when they have one of a call's controls
  if (kind === 'teams') return 'maybe';
  // Meet in a language that isn't in the list: other people's tiles are there only in a call
  return readCall(kind, l.windows).participants.length > 1 ? 'call' : 'left';
}
