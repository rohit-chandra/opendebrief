// The follow-up email of the meeting in the window. It is drafted only while the user wants that, and OpenDebrief never sends it: it
// opens in the user's own email. What they change is kept in email.json in the meeting's folder.

import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { compose, hints, link, type About, type Email, type Way } from '../email/email';
import { replaceFile } from './folder';

export interface Draft extends Email {
  dir: string;
  hints: string[];
  /** the user changed it */
  edited: boolean;
  /** the user changed it, and the summary or a name has changed since */
  behind: boolean;
  /** when it was last opened in the user's email, as an ISO time */
  opened: string | null;
}
export interface EmailState {
  on: boolean;
  way: Way;
  draft: Draft | null;
}
/** whole: the text is in the email. paste: it was too long, so it is on the clipboard. failed: nothing opened */
export type Opened = 'whole' | 'paste' | 'failed';

interface Saved extends Email {
  /** the draft that the user started from */
  from: Email;
  opened: string | null;
}
type Meeting = Omit<About, 'me' | 'others'> & { dir: string };

const same = (a: Email, b: Email) => a.subject === b.subject && a.body === b.body;
const isEmail = (x: unknown): x is Email => typeof (x as Email | null)?.subject === 'string' && typeof (x as Email).body === 'string';

export class FollowUp {
  readonly state: EmailState;
  /** meetings whose email was asked for, though not every meeting gets one */
  private readonly wanted = new Set<string>();
  private written?: { from: unknown[]; dir: string; email: Email; hints: string[]; saved: Saved | null };

  constructor(
    private readonly o: { on: boolean; way: Way; windows: boolean; people(dir: string): Pick<About, 'me' | 'others'>; keep(on: boolean, way: Way): void; open(url: string): Promise<void>; copy(text: string): void; changed(): void },
  ) {
    this.state = { on: o.on, way: o.way, draft: null };
  }

  /** the state for the window, with the draft for the finished meeting it shows */
  show(m: Meeting | null, name: string): EmailState {
    if (!m || !(this.state.on || this.wanted.has(m.dir))) {
      this.written = undefined;
      this.state.draft = null;
      return this.state;
    }
    // asked ten times a second, so it is written again only when something it is made of has changed
    const from = [m.dir, m.title, m.minutes, m.lines, name];
    if (!this.written || from.some((x, i) => x !== this.written!.from[i])) {
      const about = { ...m, ...this.o.people(m.dir) };
      this.written = { from, dir: m.dir, email: compose(about), hints: hints(about), saved: read(m.dir) };
      this.draw();
    }
    return this.state;
  }

  private draw(): void {
    const { dir, email, hints, saved } = this.written!;
    const edited = !!saved && !same(saved, saved.from);
    const { subject, body } = edited ? saved : email;
    this.state.draft = { dir, subject, body, hints, edited, behind: edited && !same(saved.from, email), opened: saved?.opened ?? null };
  }

  /** an email about this meeting only */
  want(dir: string): void {
    this.wanted.add(dir);
    this.o.changed();
  }
  turn(on: boolean): void {
    this.state.on = on;
    this.o.keep(on, this.state.way);
    this.o.changed();
  }
  use(way: Way): void {
    this.state.way = way;
    this.o.keep(this.state.on, way);
    this.o.changed();
  }

  /** what the user typed. null: back to the draft made from the summary */
  save(dir: string, typed: Email | null): void {
    const w = this.written;
    if (!w || w.dir !== dir) return;
    const was = w.saved;
    const from = was && this.state.draft!.edited ? was.from : w.email;
    this.put(typed ? { subject: typed.subject, body: typed.body, from, opened: was?.opened ?? null } : { ...w.email, from: w.email, opened: was?.opened ?? null });
  }

  async send(dir: string): Promise<Opened> {
    const { draft, way } = this.state;
    if (!draft || draft.dir !== dir) return 'failed';
    const { url, whole } = link(way, draft, this.o.windows);
    if (!whole) this.o.copy(draft.body);
    try {
      await this.o.open(url);
    } catch {
      return 'failed';
    }
    const w = this.written;
    try {
      if (w?.dir === dir) this.put({ subject: draft.subject, body: draft.body, from: w.saved && draft.edited ? w.saved.from : w.email, opened: new Date().toISOString() });
    } catch {
      /* the email is open, which matters more than the note that it was */
    }
    return whole ? 'whole' : 'paste';
  }
  copy(dir: string): void {
    const { draft } = this.state;
    if (draft?.dir === dir) this.o.copy(draft.body);
  }

  private put(saved: Saved): void {
    this.written!.saved = saved;
    this.draw();
    this.o.changed();
    replaceFile(path.join(this.written!.dir, 'email.json'), JSON.stringify(saved, null, 2));
  }
}

function read(dir: string): Saved | null {
  try {
    const x = JSON.parse(readFileSync(path.join(dir, 'email.json'), 'utf8')) as (Email & Partial<Saved>) | null;
    if (x && isEmail(x) && isEmail(x.from)) return { subject: x.subject, body: x.body, from: x.from, opened: typeof x.opened === 'string' && !Number.isNaN(Date.parse(x.opened)) ? x.opened : null };
  } catch {
    /* it was never changed or opened */
  }
  return null;
}
