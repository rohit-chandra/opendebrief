// What a ticket says, and which task it came from. No network in here.

import type { Task } from '../minutes/minutes';
import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import type { Person } from './jira';

/** One ticket made from a meeting. They are kept in tickets.json in its folder, because minutes.json can be written again. */
export interface Ticket {
  /** null: it was sent, but the answer never came, so nobody knows whether it exists */
  key: string | null;
  url: string | null;
  /** the task as it was then */
  text: string;
  line: number;
  at: string;
}

export const isTicket = (x: unknown): x is Ticket => {
  const t = x as Partial<Ticket> | null;
  return !!t && (t.key === null || typeof t.key === 'string') && (t.url === null || (typeof t.url === 'string' && /^https?:\/\//.test(t.url))) && typeof t.text === 'string' && Number.isInteger(t.line);
};

/** For each task its ticket. Its words can have changed since (a corrected name, a summary written again), so the line it came from counts too. */
export function ticketsOf(listed: readonly Pick<Task, 'text' | 'line'>[], tickets: readonly Ticket[], discarded: readonly Pick<Task, 'text' | 'line'>[] = []): (Ticket | null)[] {
  // a discarded task keeps its ticket, or another task from the same line would get it
  const tasks = [...listed, ...discarded];
  const left = [...tickets];
  const out: (Ticket | null)[] = tasks.map(() => null);
  const rules: ((t: Pick<Task, 'text' | 'line'>, k: Ticket) => boolean)[] = [(t, k) => t.line === k.line && t.text === k.text, (t, k) => t.line === k.line];
  for (const same of rules)
    tasks.forEach((t, i) => {
      const at = out[i] ? -1 : left.findIndex((k) => same(t, k));
      if (at >= 0) out[i] = left.splice(at, 1)[0];
    });
  return out.slice(0, listed.length);
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The day that was meant by "by Friday", said on that day. null when it can be read in more than one way ("next Friday", "soon"): the person fills it in. */
export function dayOf(due: string | null, said: number): string | null {
  const words = (due ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\b(by|on|before|until|the|of|at|latest|end|eod|day|morning|afternoon|evening|night|noon|this|for|due)\b/g, ' ').split(/\s+/).filter(Boolean);
  // "before Friday" is Thursday to one person and Friday to the next
  if (/\b(before|this)\b/i.test(due ?? '') && !/\bthis (morning|afternoon|evening)\b/i.test(due ?? '')) return null;
  const on = new Date(said);
  const plus = (n: number) => iso(new Date(on.getFullYear(), on.getMonth(), on.getDate() + n));
  if (!words.length) return /\b(end of (the )?day|eod|tonight|this (morning|afternoon|evening))\b/i.test(due ?? '') ? plus(0) : null;
  if (words.length === 1) {
    const [w] = words;
    if (w === 'today' || w === 'tonight') return plus(0);
    if (w === 'tomorrow') return plus(1);
    const day = DAYS.indexOf(w);
    // on a Friday, "by Friday" can be today or in a week
    return day >= 0 && day !== on.getDay() ? plus((day - on.getDay() + 7) % 7) : null;
  }
  if (words.length !== 2) return null;
  const month = MONTHS.findIndex((m) => words.includes(m));
  const date = Number(words.find((w) => /^\d{1,2}(st|nd|rd|th)?$/.test(w))?.replace(/\D/g, ''));
  if (month < 0 || !date) return null;
  // the first such day from then on
  for (const year of [on.getFullYear(), on.getFullYear() + 1]) {
    const d = new Date(year, month, date);
    if (d.getMonth() !== month) return null;
    if (iso(d) >= plus(0)) return iso(d);
  }
  return null;
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The one person of that very name, in either order ("Shah, Priya"). Two of them, or only a similar name: nobody. */
export function samePerson(name: string, people: readonly Person[]): Person | null {
  const parts = (s: string) => plain(s).split(' ').sort().join(' ');
  // a first name alone fits too many
  if (!plain(name).includes(' ')) return null;
  const same = people.filter((p) => parts(p.name) === parts(name));
  return same.length === 1 ? same[0] : null;
}

/** what people said can't become a link, a picture or a mention in Jira */
const literal = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]|<>~#]/g, (c) => `\\${c}`);

export function description(t: Pick<Task, 'line' | 'due'>, lines: readonly Line[], meeting: { title: string; startedAt: number }, me: string | null, quote: boolean): string {
  const l = lines[t.line];
  const when = new Date(meeting.startedAt).toLocaleDateString('en-US', { dateStyle: 'long' });
  const out: string[] = [];
  if (quote && l) out.push(`> ${literal(l.text)}`, `${literal(l.track === 'me' ? (me ?? 'The person who made this ticket') : speakerLabel(l))}, ${clock(l.startMs)} into the meeting`);
  if (t.due) out.push(`When, as it was said: ${literal(t.due)}`);
  out.push(`From the meeting "${literal(meeting.title)}" on ${when}. Written with OpenDebrief.`);
  return out.join('\n\n');
}
