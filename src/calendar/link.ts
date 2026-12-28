// A calendar's private link: Google's "secret address in iCal format", or a calendar published from Outlook. It needs no sign-in, so
// whoever has the link can read the calendar. The app keeps it like a password.

import ICAL from 'ical.js';
import type { Fetch } from '../jira/oauth';
import { guest, others, type Event, type Me, type Reply } from './event';

const ANSWER_MS = 60_000;
const MOST_BYTES = 40_000_000;
/** a meeting every minute for years is a broken calendar, not a busy one */
const MOST_TIMES = 20_000;
const REPLY: Record<string, Reply> = { ACCEPTED: 'yes', TENTATIVE: 'maybe', DECLINED: 'no' };

/** The link as it is fetched, or null if it can't be one. A test's own server is on this computer. */
export function address(typed: string, test = false): string | null {
  try {
    const url = new URL(typed.trim().replace(/^webcals?:/i, 'https:'));
    return url.protocol === 'https:' || (test && url.protocol === 'http:' && url.hostname === '127.0.0.1') ? url.href : null;
  } catch {
    return null;
  }
}

export async function download(fetch: Fetch, url: string): Promise<string> {
  const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(ANSWER_MS) });
  if (!r.ok) throw new Error(r.status === 404 || r.status === 403 || r.status === 401 ? 'This calendar link does not work any more. Copy it again from your calendar.' : `The calendar could not be read (${r.status}).`);
  if (Number(r.headers.get('content-length')) > MOST_BYTES) throw new Error('This calendar is too big to read.');
  const text = await r.text();
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new Error('This link shows a web page, not a calendar. Copy the one that ends in .ics.');
  return text;
}

/** what Outlook and Google call a meeting when the link may not say more, in the languages with the most users */
const ONLY_BUSY = new Set(
  ['busy', 'free', 'tentative', 'away', 'out of office', 'working elsewhere', 'beschäftigt', 'gebucht', 'frei', 'mit vorbehalt', 'abwesend', 'außer haus', 'occupé', 'occupé(e)', 'disponible', 'provisoire', 'absent', 'absent(e)', 'absent du bureau', 'ocupado', 'libre', 'provisional', 'fuera de la oficina', 'livre', 'provisório', 'fora do escritório', 'occupato', 'disponibile', 'provvisorio', 'fuori sede', 'bezet', 'vrij', 'voorlopig', 'niet aanwezig'],
);
/** The link says when the user is busy and nothing else. Many companies allow no more than that, and there is no brief without a title or guests. */
export function onlyBusy(text: string): boolean {
  const meetings = text.replace(/\r?\n[ \t]/g, '').match(/^BEGIN:VEVENT\r?$[\s\S]*?^END:VEVENT/gm) ?? [];
  return meetings.length > 0 && meetings.every((e) => !/^(ATTENDEE|ORGANIZER)[;:]/m.test(e) && ONLY_BUSY.has((/^SUMMARY[^:\r\n]*:(.*)$/m.exec(e)?.[1] ?? 'busy').trim().toLowerCase()));
}

/** Years of old meetings are most of a calendar. Only those that repeat, or are near, need a closer look. */
function nearby(text: string, from: number, to: number): string {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
  // a day more on each side for time zones, and one for a meeting that began before
  const [first, last] = [day(from - 2 * 86_400_000), day(to + 86_400_000)];
  return text.replace(/^BEGIN:VEVENT\r?\n[\s\S]*?^END:VEVENT\r?\n?/gm, (e) => {
    if (/^(RRULE|RDATE|RECURRENCE-ID)[;:]/m.test(e)) return e;
    const at = /^DTSTART[^:\r\n]*:(\d{8})/m.exec(e)?.[1];
    return !at || (at >= first && at <= last) ? e : '';
  });
}

/** whose calendar it is: Google names it after its owner's address */
export function owner(text: string): string | null {
  return /^X-WR-CALNAME:(\S+@\S+\.\S+?)\s*$/m.exec(text)?.[1].toLowerCase() ?? null;
}

/** The meetings that touch [from, to), in order of time. Repeated ones come one by one. */
export function events(text: string, me: Me, from: number, to: number): Event[] {
  const calendar = new ICAL.Component(ICAL.parse(nearby(text, from, to)) as unknown[]);
  const mail = owner(text);
  const mine = mail ? { ...me, emails: [...me.emails, mail] } : me;
  const all = calendar.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c));
  const out: Event[] = [];
  const add = (e: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    const [a, b] = [start.toJSDate().getTime(), end.toJSDate().getTime()];
    if (start.isDate || b <= from || a >= to) return;
    const c = e.component;
    if (String(c.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED') return;
    const person = (p: ICAL.Property) => guest(param(p, 'cn'), String(p.getFirstValue() ?? '').replace(/^mailto:/i, ''), REPLY[(param(p, 'partstat') ?? '').toUpperCase()] ?? null);
    const invited = c.getAllProperties('attendee').filter((p) => !/^(ROOM|RESOURCE)$/i.test(param(p, 'cutype') ?? ''));
    const people = [...c.getAllProperties('organizer'), ...invited].map(person);
    if (people.some((g) => g && g.reply === 'no' && g.email && mine.emails.includes(g.email))) return;
    // the host is there too, but their answer stands only where they are invited as well
    const answers = people.map((g) => g && { ...g, reply: g.reply ?? people.find((x) => x?.email && x.email === g.email && x.reply)?.reply ?? null });
    out.push({ id: `${e.uid} ${a}`, title: e.summary?.trim() || 'Meeting without a title', start: a, end: b, guests: others(answers, mine) });
  };
  const changed = Map.groupBy(all.filter((e) => e.isRecurrenceException()), (e) => e.uid);
  for (const e of all) {
    if (e.isRecurrenceException()) continue;
    try {
      if (!e.isRecurring()) {
        add(e, e.startDate, e.endDate);
        continue;
      }
      for (const x of changed.get(e.uid) ?? []) e.relateException(x);
      changed.delete(e.uid);
      const each = e.iterator();
      let at: ICAL.Time | null;
      for (let i = 0; i < MOST_TIMES && (at = each.next()); i++) {
        // a day later, because one can have been moved forward
        if (at.toJSDate().getTime() >= to + 7 * 86_400_000) break;
        if (at.toJSDate().getTime() < from - 31 * 86_400_000) continue;
        const o = e.getOccurrenceDetails(at);
        add(o.item, o.startDate, o.endDate);
      }
    } catch {
      /* one broken entry doesn't take the others with it */
    }
  }
  // only this one time was shared with the user, not the whole row
  for (const list of changed.values()) for (const e of list) add(e, e.startDate, e.endDate);
  return out.sort((a, b) => a.start - b.start);
}

function param(p: ICAL.Property, name: string): string | null {
  const v = p.getParameter(name);
  return typeof v === 'string' ? v : (v?.[0] ?? null);
}
