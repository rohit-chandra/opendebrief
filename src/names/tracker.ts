// Who was in the call and who was talking, from readings of the call app's window, on meeting time.
// Adapted from Yogurt's callNames/index.ts (MIT, Copyright (c) 2026 Frigade), see THIRD_PARTY_NOTICES.md.

import type { CallSample } from './attribute';
import { OneName } from './oneName';
import { readCall, summarize, type AxWindow, type CallKind } from './parse';
import { meetingTitle, Titles } from './title';

export type WatchLine = { t: number; app?: string; windows?: AxWindow[]; error?: string; hidden?: boolean };

/** the call apps whose window can be read: by program name on Windows, bundle ID on a Mac, program name or Flatpak ID on Linux */
export const CALL_APPS: Record<string, { name: string; kind: CallKind }> = {
  'ms-teams.exe': { name: 'Teams', kind: 'teams' },
  'teams.exe': { name: 'Teams', kind: 'teams' },
  'zoom.exe': { name: 'Zoom', kind: 'zoom' },
  'chrome.exe': { name: 'Chrome', kind: 'meet' },
  'msedge.exe': { name: 'Edge', kind: 'meet' },
  'brave.exe': { name: 'Brave', kind: 'meet' },
  'firefox.exe': { name: 'Firefox', kind: 'meet' },

  'com.microsoft.teams2': { name: 'Teams', kind: 'teams' },
  'com.microsoft.teams': { name: 'Teams', kind: 'teams' },
  'us.zoom.xos': { name: 'Zoom', kind: 'zoom' },
  'com.google.Chrome': { name: 'Chrome', kind: 'meet' },
  'com.microsoft.edgemac': { name: 'Edge', kind: 'meet' },
  'com.brave.Browser': { name: 'Brave', kind: 'meet' },
  'org.mozilla.firefox': { name: 'Firefox', kind: 'meet' },
  'com.apple.Safari': { name: 'Safari', kind: 'meet' },
  'company.thebrowser.Browser': { name: 'Arc', kind: 'meet' },
  'company.thebrowser.dia': { name: 'Dia', kind: 'meet' },

  'teams-for-linux': { name: 'Teams', kind: 'teams' },
  'com.github.IsmaelMartinez.teams_for_linux': { name: 'Teams', kind: 'teams' },
  zoom: { name: 'Zoom', kind: 'zoom' },
  'us.zoom.Zoom': { name: 'Zoom', kind: 'zoom' },
  chrome: { name: 'Chrome', kind: 'meet' },
  'google-chrome': { name: 'Chrome', kind: 'meet' },
  chromium: { name: 'Chromium', kind: 'meet' },
  'chromium-browser': { name: 'Chromium', kind: 'meet' },
  'org.chromium.Chromium': { name: 'Chromium', kind: 'meet' },
  msedge: { name: 'Edge', kind: 'meet' },
  'com.microsoft.Edge': { name: 'Edge', kind: 'meet' },
  brave: { name: 'Brave', kind: 'meet' },
  firefox: { name: 'Firefox', kind: 'meet' },
  'firefox-bin': { name: 'Firefox', kind: 'meet' },
};
/** the call apps mark who is talking about this late */
const APP_LAG_MS = 750;
/** how far back the people seen count for the size of the call */
const RECENT_MS = 60_000;

export type CallState = { app: string | null; people: number; talking: string[]; error: string | null };

export class NameTracker {
  private samples: (Omit<CallSample, 'ms'> & { t: number })[] = [];
  /** wall clock when meeting time was 0: the earliest any audio could have been heard */
  private zero = Infinity;
  private pictured = new Set<string>();
  private lastError = '';
  private readonly titles = new Titles();
  private readonly names: OneName;
  state: CallState = { app: null, people: 0, talking: [], error: null };

  constructor(
    private readonly myNames: () => string[],
    private readonly log: (s: string) => void,
  ) {
    this.names = new OneName(myNames());
  }

  /** what the call app calls the meeting, as far as it says */
  get title(): string | null {
    return this.titles.best;
  }

  /** audio that ends at meeting time endMs has just arrived */
  heard(endMs: number, now = Date.now()): void {
    this.zero = Math.min(this.zero, now - endMs);
  }

  reading(l: WatchLine): void {
    if (!l.app || !l.windows) {
      const error = l.error ?? 'nothing read';
      if (error !== this.lastError) this.log(`call window: ${error}${l.hidden ? ' (minimised)' : ''}`);
      this.lastError = error;
      this.samples.push({ t: l.t, speaking: [], participants: [], me: null, ok: false });
      this.state = { app: this.state.app, people: 0, talking: [], error: l.hidden ? 'hidden' : error };
      return;
    }
    this.lastError = '';
    const app = CALL_APPS[l.app];
    if (!app) return;
    // a browser showing Teams is read as Teams
    const kind: CallKind = app.kind === 'meet' && l.windows.some((w) => /\bMicrosoft Teams\b/i.test(w.title ?? '')) ? 'teams' : app.kind;
    const { byMute, ...r } = readCall(kind, l.windows, { myNames: this.myNames() });
    const most = Math.max(r.participants.length, ...this.samples.filter((x) => x.ok !== false && l.t - x.t <= RECENT_MS).map((x) => x.participants.length));
    // only mute states were shown, and someone may be out of sight: no evidence of who talks
    if (byMute && most > r.participants.length) r.speaking = [];
    this.samples.push({ t: l.t, ...r, most });
    this.names.learn(r);
    this.titles.add(meetingTitle(kind, l.windows, [...r.participants, ...(r.me ? [r.me] : []), ...this.myNames()]));
    this.picture(kind, l.windows, r.participants.length, r.speaking.length);
    this.state = { app: app.kind === 'meet' ? `${kind === 'teams' ? 'Teams' : 'Google Meet'} in ${app.name}` : app.name, people: r.participants.length, talking: this.names.in(r).speaking, error: null };
  }

  timeline(): CallSample[] {
    if (!Number.isFinite(this.zero)) return [];
    return this.samples.map(({ t, ...r }) => ({ ...r, ms: t - this.zero - APP_LAG_MS }));
  }

  /** The window's shape goes to the log when it first shows something new, with every name and title blanked out. */
  private picture(kind: CallKind, windows: AxWindow[], people: number, talking: number): void {
    const stage = talking ? 'talking' : people >= 3 ? 'nobody marked' : people ? 'people' : 'empty';
    if (this.pictured.has(stage)) return;
    this.pictured.add(stage);
    this.log(`call window: ${kind}, ${people} people, ${talking} talking. Its shape, names left out:\n${summarize(windows, talking || people ? 250 : 60)}`);
  }
}
