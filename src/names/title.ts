// The meeting's own title, as the call app shows it. The scheduled title is what these apps put there, so no calendar
// is needed. Every rule fails towards null: then the recording goes by its date and time.
//
// Teams:  "Weekly sync | Microsoft Teams"; small window: "Meeting compact view | Weekly sync | Microsoft Teams"
// Meet:   "Meet - Weekly sync", or "Meet - abc-defg-hij" when the call has no calendar event
// Zoom:   on Windows, version 7 can title its window with the topic, and otherwise writes "Zoom Meeting"; on a Mac the
//         topic is on the information button above the picture

import type { AxNode, AxWindow, CallKind } from './parse';

const MAX = 120;
const plain = (s: string) => s.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();

/** what a browser adds after the page's title: other tabs, the profile, its own name */
const BROWSER = /\s+[-–—]\s+(?:Google Chrome|Chromium|Brave|Mozilla Firefox|Microsoft Edge)(?:\s.*)?$/i;
const MORE_TABS = / and \d+ (?:more|other) (?:pages?|tabs?)(?:\s+[-–—]\s+.*)?$/i;
const page = (title: string) => title.replace(BROWSER, '').replace(MORE_TABS, '').replace(/^\(\d+\)\s+/, '');

const MEET = /^Meet\s*[-–—:]\s+(.+)$/;
const MEET_CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i;

const TEAMS = /^(.+?)\s*\|\s*Microsoft Teams\b/i;
/** Teams' small window puts its own name first */
const COMPACT = /^(?:(?:meeting|call) compact view|compact (?:meeting|call) view|kompakte besprechungsansicht)$/i;
/** the main window's sections, and names that say nothing */
const NOT_A_TITLE = /^(?:chat|calendar|calls?|activity|teams|files|people|apps|onedrive|copilot|meeting|meet now|(?:microsoft )?teams meeting|microsoft teams)$/i;
const EMAIL = /^\S+@\S+\.\S+$/;

const ZOOM_INFO = new Set(['MeetingTopBarInfoButton', 'ZMMeetingInfoButton']);
const ZOOM_OWN = /^(?:zoom|zoom workplace|(?:zoom )?(?:meeting|webinar)(?: (?:id\b.*|\d+[- ]minutes?|on web))?|zoom webinar\b.*|meeting info(?:rmation)?|(?:view )?meeting information|participants(?: \(\d+\))?|(?:meeting )?chat|waiting room|screen sharing.*|video render)$/i;

const each = (n: AxNode, fn: (n: AxNode) => void): void => {
  fn(n);
  for (const k of n.k ?? []) each(k, fn);
};

/** the page's own title when the browser gives it, else the window's without what the browser added */
function pages(w: AxWindow): string[] {
  const out: string[] = [];
  each(w.tree, (n) => {
    if ((n.r === 'document web' || n.r === 'AXWebArea') && (n.t || n.d)) out.push(plain((n.t ?? n.d)!).replace(/^\(\d+\)\s+/, ''));
  });
  return [...out, page(plain(w.title ?? ''))];
}

function teams(title: string): string | null {
  const m = TEAMS.exec(title.replace(/^\(\d+\)\s+/, ''));
  // everything before the last "| Microsoft Teams", because a meeting's title can have a "|" too
  const parts = m ? title.replace(/^\(\d+\)\s+/, '').replace(/\s*\|\s*Microsoft Teams\b.*$/i, '').split(/\s+\|\s+/) : [];
  if (parts.length > 1 && COMPACT.test(parts[0])) parts.shift();
  // with several accounts: "Weekly sync | Contoso | sam@contoso.com"
  if (parts.length > 2 && EMAIL.test(parts.at(-1)!)) parts.splice(-2);
  const first = parts[0];
  return first && !NOT_A_TITLE.test(first) && !COMPACT.test(first) ? parts.join(' | ') : null;
}

function meet(title: string): string | null {
  const name = MEET.exec(title)?.[1];
  return name && !MEET_CODE.test(name) ? name : null;
}

function zoom(windows: AxWindow[]): string | null {
  const found: string[] = [];
  for (const w of windows) each(w.tree, (n) => {
    if (n.i && ZOOM_INFO.has(n.i)) found.push(n.d ?? '', n.t ?? '');
  });
  return [...found, ...windows.map((w) => w.title ?? '')].map(plain).find((t) => t && !ZOOM_OWN.test(t)) ?? null;
}

/** people: who is in the call. A call between two people is titled with the other one's name, which is no title. */
export function meetingTitle(kind: CallKind, windows: AxWindow[], people: readonly string[]): string | null {
  let title: string | null = null;
  if (kind === 'zoom') title = zoom(windows);
  else for (const w of windows) for (const t of pages(w)) title ??= kind === 'meet' ? meet(t) : kind === 'teams' ? teams(t) : null;
  if (!title) return null;
  const names = new Set(people.map((p) => plain(p).toLowerCase()));
  if (names.has(title.toLowerCase()) || title.split(/,\s*/).every((p) => names.has(p.toLowerCase()))) return null;
  return title.length > MAX ? `${title.slice(0, MAX).trimEnd()}…` : title;
}

/** One recording can see more than one title (a lobby, a second call): the one that was there longest counts. */
export class Titles {
  private readonly seen = new Map<string, number>();
  add(title: string | null): void {
    if (title) this.seen.set(title, (this.seen.get(title) ?? 0) + 1);
  }
  get best(): string | null {
    let best: string | null = null;
    for (const [t, n] of this.seen) if (best === null || n > this.seen.get(best)!) best = t;
    return best;
  }
}
