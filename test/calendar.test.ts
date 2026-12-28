import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { address, events, onlyBusy, owner } from '../src/calendar/link';
import { CalendarAccount, TELL_MS } from '../src/main/calendar';
import { History } from '../src/main/history';
import type { Brief } from '../src/brief/brief';
// @ts-expect-error plain JavaScript, shared with the scripts
import { CLIENT, meeting, microsoft, throughBrowser } from './calendar/microsoft.mjs';

const MIN = 60_000;
const HOUR = 60 * MIN;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ms: any;
let data: string;
let meetings: string;
let now: number;
let opened: string[];
let told: Brief[];
let allow: boolean | null;
let free: boolean;
const lock = { lock: (t: string) => Buffer.from(t).toString('base64'), open: (t: string) => Buffer.from(t, 'base64').toString() };
const all: CalendarAccount[] = [];
const account = (o: { fetch?: typeof fetch; safe?: { lock(t: string): string | null; open(t: string): string | null } } = {}) => {
  const history = new History();
  const a = new CalendarAccount({
    data,
    client: CLIENT,
    places: { login: `${ms.url}/common/oauth2/v2.0`, graph: `${ms.url}/v1.0` },
    test: true,
    fetch: (o.fetch ?? fetch) as never,
    safe: o.safe ?? lock,
    open: (url) => {
      opened.push(url);
      if (allow !== null) void throughBrowser(url, allow);
    },
    raise: () => {},
    changed: () => {},
    myName: () => 'Sam Lee',
    meetings: () => history.list([meetings]),
    free: () => free,
    tell: (b) => told.push(b),
    now: () => now,
  });
  all.push(a);
  return a;
};
const ready = async (a = account()) => {
  await a.signIn();
  expect(a.state).toMatchObject({ step: 'on', error: null });
  return a;
};
const folder = (name: string, title: string, who: string, tasks: { text: string; owner: string | null; due: string | null; line: number }[]) => {
  const dir = join(meetings, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'transcript.json'), JSON.stringify({ callTitle: title, startedAt: new Date(now - 24 * HOUR).toISOString(), lines: [{ track: 'them', startMs: 0, endMs: 2000, speaker: who, text: 'I will write the release notes by Friday.' }] }));
  writeFileSync(join(dir, 'minutes.json'), JSON.stringify({ title, summary: 'What is left before the release.', decisions: [], tasks }));
  return dir;
};

beforeEach(async () => {
  ms = await microsoft();
  data = mkdtempSync(join(tmpdir(), 'od-c-'));
  meetings = join(data, 'meetings');
  now = Date.now();
  opened = [];
  told = [];
  allow = true;
  free = true;
  ms.events = [meeting('Release planning', now + 7 * MIN, 30, [['Shah, Priya', 'priya@northwind.example', 'accepted'], ['Tom Berg', 'tom@northwind.example', 'declined']])];
});
afterEach(() => {
  for (const a of all.splice(0)) a.close();
  ms.close();
});

describe('a Microsoft account', () => {
  it("signs in through the company's page and shows who comes, without the user", async () => {
    const a = await ready();
    expect(a.state).toMatchObject({ who: 'sam@northwind.example', way: 'microsoft', kept: true });
    expect(a.state.next).toMatchObject([{ title: 'Release planning', start: now + 7 * MIN, end: now + 37 * MIN, people: [{ name: 'Priya Shah', reply: 'yes' }, { name: 'Tom Berg', reply: 'no' }] }]);
  });
  it('is kept, never in plain text, and read again when the app opens', async () => {
    await ready();
    expect(readFileSync(join(data, 'calendar.json'), 'utf8')).not.toMatch(/access-|refresh-|northwind/);
    const b = account();
    expect(b.state.step).toBe('reading');
    await b.start();
    expect(b.state.next).toHaveLength(1);
    expect(opened).toHaveLength(1);
  });
  it('is not kept on a computer without a safe', async () => {
    const a = await ready(account({ safe: { lock: () => null, open: () => null } }));
    expect(a.state.kept).toBe(false);
    expect(account().state.step).toBe('off');
  });
  it('leaves out what is cancelled, declined, for a whole day, or a room', async () => {
    const at = now + HOUR;
    ms.events = [
      meeting('Cancelled', at, 30, [], { isCancelled: true }),
      meeting('Declined', at, 30, [], { responseStatus: { response: 'declined' } }),
      meeting('Holiday', at, 1440, [], { isAllDay: true }),
      meeting('', at, 30, [['Tom Berg', 'tom@x.example']]),
    ];
    ms.events[3].attendees.push({ type: 'resource', status: { response: 'accepted' }, emailAddress: { name: 'Room 4', address: 'r4@x.example' } });
    const a = await ready();
    expect(a.state.next.map((b) => [b.title, ...b.people.map((p) => p.name)])).toEqual([['Meeting without a title', 'Tom Berg']]);
  });
  it('knows the user by the address they organize with, also when they sign in with another', async () => {
    ms.user = { name: 'S. Lee', email: 'u123@northwind.example' };
    ms.events = [meeting('Mine', now + HOUR, 30, [['Tom Berg', 'tom@x.example']], { isOrganizer: true, organizer: { emailAddress: { name: 'Samuel Lee', address: 'sam@northwind.example' } } })];
    ms.events[0].attendees[0].emailAddress.name = 'Samuel Lee';
    expect((await ready()).state.next[0].people.map((p) => p.name)).toEqual(['Tom Berg']);
  });
  it('reads a calendar of several pages', async () => {
    ms.page = 1;
    ms.events.push(meeting('Second', now + HOUR, 30, []), meeting('Third', now + 2 * HOUR, 30, []));
    expect((await ready()).state.next.map((b) => b.title)).toEqual(['Release planning', 'Second', 'Third']);
  });
  it('says what to do when the company has to approve the app, and can be tried again', async () => {
    ms.unapproved = true;
    allow = false;
    const a = account();
    await a.signIn();
    expect(a.state).toMatchObject({ step: 'off', error: expect.stringMatching(/IT approve/) });
    ms.unapproved = false;
    allow = true;
    ms.forbidden = true;
    await a.signIn();
    expect(a.state.error).toMatch(/Ask your IT/);
    ms.forbidden = false;
    await a.read();
    expect(a.state).toMatchObject({ step: 'on', error: null });
  });
  it('can be cancelled', async () => {
    allow = null;
    const a = account();
    const going = a.signIn();
    while (!opened.length) await new Promise((r) => setTimeout(r, 5));
    a.cancel();
    await going;
    expect(a.state).toMatchObject({ step: 'off', error: null });
  });
  it('takes no code but the one it asked for', async () => {
    allow = null;
    const a = account();
    const going = a.signIn();
    while (!opened.length) await new Promise((r) => setTimeout(r, 5));
    const back = new URL(opened[0]).searchParams.get('redirect_uri')!.replace('localhost', '127.0.0.1');
    expect((await fetch(`${back}/?code=stolen&state=guess`)).status).toBe(404);
    expect(a.state.step).toBe('waiting');
    await throughBrowser(opened[0]);
    await going;
    expect(a.state.step).toBe('on');
  });
  it('renews its key when it is old or ends early, and signs out when the company took it back', async () => {
    const a = await ready();
    now += 2 * HOUR;
    await a.read();
    ms.expire();
    await a.read();
    expect(a.state).toMatchObject({ step: 'on', error: null });
    ms.expire();
    ms.revoke();
    await a.read();
    expect(a.state).toMatchObject({ step: 'off', next: [], error: expect.stringMatching(/Sign in again/) });
    expect(account().state.step).toBe('off');
  });
  it('goes on with what it knows while there is no network', async () => {
    let down = false;
    const a = await ready(account({ fetch: ((u: string, i: RequestInit) => (down ? Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')) : fetch(u, i))) as never }));
    down = true;
    await a.read();
    expect(a.state).toMatchObject({ step: 'on', error: expect.stringMatching(/graph\.microsoft\.com/) });
    expect(a.state.next).toHaveLength(1);
  });
  it('forgets everything when it is disconnected', async () => {
    const a = await ready();
    a.off();
    expect(a.state).toMatchObject({ step: 'off', next: [], who: null });
    expect(existsSync(join(data, 'calendar.json'))).toBe(false);
  });
});

describe('the brief', () => {
  it('has the last meeting and its open tasks, and remembers a tick', async () => {
    const dir = folder('2026-12-21 09.30.00', 'Release planning', 'Priya Shah', [{ text: 'Write the release notes', owner: 'Priya Shah', due: 'by Friday', line: 0 }, { text: 'Fix the form', owner: 'You', due: null, line: 0 }]);
    const a = await ready();
    expect(a.state.next[0]).toMatchObject({ last: { dir, summary: 'What is left before the release.' }, tasks: [{ text: 'Fix the form' }, { text: 'Write the release notes' }] });
    expect(a.has(dir)).toBe(true);
    expect(a.has('/etc')).toBe(false);
    a.done('/etc', 0, true);
    a.done(dir, 9, true);
    expect(existsSync(join(dir, 'done.json'))).toBe(false);
    a.done(dir, 1, true);
    expect(a.state.next[0].tasks[0].done).toBe(true);
    a.done(dir, 1, false);
    a.done(dir, 1, true);
    await a.look();
    expect(a.state.next[0].tasks.map((t) => t.text)).toEqual(['Write the release notes']);
  });
  it('knows people who were in the call and said nothing', async () => {
    const dir = folder('2026-12-21 09.30.00', 'Numbers', 'Ana Ruiz', []);
    writeFileSync(join(dir, 'call-window.json'), JSON.stringify([{ ms: 0, speaking: [], participants: ['Sam Lee', 'Tom Berg', 'Ana Ruiz'], me: 'Sam Lee' }]));
    expect((await ready()).state.next[0].people.find((p) => p.name === 'Tom Berg')?.met).toMatchObject({ dir });
  });
  it('is told once, five minutes before, never during a recording or when it is turned off', async () => {
    const a = await ready();
    await a.tick();
    expect(told).toHaveLength(0);
    now += 7 * MIN - TELL_MS;
    free = false;
    await a.tick();
    expect(told).toHaveLength(0);
    free = true;
    await a.tick();
    await a.tick();
    expect(told.map((b) => b.title)).toEqual(['Release planning']);
    ms.events.push(meeting('Next', now + 4 * MIN, 30, []));
    a.tell(false);
    await a.read();
    await a.tick();
    expect(told).toHaveLength(1);
    expect(account().state.tell).toBe(false);
  });
  it('goes on to the next meeting when one is over', async () => {
    ms.events.push(meeting('Second', now + HOUR, 30, []));
    const a = await ready();
    now += 12 * MIN;
    await a.look();
    expect(a.state.next[0].title).toBe('Release planning');
    now += 10 * MIN;
    await a.look();
    expect(a.state.next[0].title).toBe('Second');
  });
});

const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
const ics = (...entries: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', 'X-WR-CALNAME:sam@northwind.example', 'BEGIN:VTIMEZONE', 'TZID:America/New_York', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD', 'END:VTIMEZONE', ...entries, 'END:VCALENDAR', ''].join('\r\n');
const entry = (...l: string[]) => ['BEGIN:VEVENT', ...l, 'END:VEVENT'].join('\r\n');
const me = { names: ['Sam Lee'], emails: [] };

describe('a private link', () => {
  const FROM = Date.UTC(2026, 11, 21);
  const read = (...e: string[]) => events(ics(...e), me, FROM, FROM + 7 * 24 * HOUR);
  it('is a calendar on the web, and nothing else', () => {
    expect(address(' webcal://x.example/a.ics ')).toBe('https://x.example/a.ics');
    for (const bad of ['http://x.example/a.ics', 'file:///etc/passwd', 'hello', '', 'http://127.0.0.1/a']) expect(address(bad)).toBeNull();
    expect(owner(ics())).toBe('sam@northwind.example');
  });
  it('gives guests with their answers, without the user and rooms', () => {
    const [e] = read(entry('UID:1', 'DTSTART:20261222T150000Z', 'DTEND:20261222T153000Z', 'SUMMARY:Plan\\, and more', 'ORGANIZER;CN=Priya Shah:mailto:priya@x.example', 'ATTENDEE;PARTSTAT=ACCEPTED;CN=Priya Shah:mailto:priya@x.example', 'ATTENDEE;PARTSTAT=TENTATIVE;CN=tom.berg@x.example:mailto:tom.berg@x.example', 'ATTENDEE;PARTSTAT=ACCEPTED;CN=sam@northwind.example:mailto:sam@northwind.example', 'ATTENDEE;CUTYPE=RESOURCE;CN=Room 4:mailto:r4@x.example'));
    expect(e).toMatchObject({ title: 'Plan, and more', start: Date.UTC(2026, 11, 22, 15), guests: [{ name: 'Priya Shah', reply: 'yes' }, { name: 'Tom Berg', reply: 'maybe' }] });
  });
  it('repeats meetings on the right hour, with their exceptions', () => {
    const rule = ['UID:2', 'SUMMARY:Weekly', 'DTSTART;TZID=America/New_York:20260601T100000', 'DTEND;TZID=America/New_York:20260601T103000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR', 'EXDATE;TZID=America/New_York:20261225T100000'];
    const moved = ['UID:2', 'SUMMARY:Weekly, moved', 'RECURRENCE-ID;TZID=America/New_York:20261223T100000', 'DTSTART;TZID=America/New_York:20261223T140000', 'DTEND;TZID=America/New_York:20261223T143000'];
    // 10:00 in New York is 15:00 UTC in winter, although the row began in summer
    expect(read(entry(...rule), entry(...moved)).map((e) => [e.title, new Date(e.start).toISOString().slice(5, 16)])).toEqual([['Weekly', '12-21T15:00'], ['Weekly, moved', '12-23T19:00']]);
  });
  it('leaves out what is cancelled, declined, over, or for a whole day', () => {
    const at = ['DTSTART:20261222T150000Z', 'DTEND:20261222T153000Z'];
    expect(read(entry('UID:1', ...at, 'STATUS:CANCELLED'), entry('UID:2', ...at, 'ATTENDEE;PARTSTAT=DECLINED:mailto:sam@northwind.example'), entry('UID:3', 'DTSTART;VALUE=DATE:20261222', 'DTEND;VALUE=DATE:20261223'), entry('UID:4', 'DTSTART:20250101T150000Z', 'DTEND:20250101T153000Z'), entry('UID:5', 'DTSTART:garbage'), entry('UID:6', ...at, 'SUMMARY:Good')).map((e) => e.title)).toEqual(['Good']);
  });
  it('is quick with years of old meetings', () => {
    const old = Array.from({ length: 20_000 }, (_, i) => entry(`UID:o${i}`, `DTSTART:${stamp(FROM - (i + 72) * HOUR)}`, `DTEND:${stamp(FROM - (i + 71) * HOUR)}`, 'SUMMARY:Old'));
    const text = ics(...old, entry('UID:n', 'DTSTART:20261222T150000Z', 'DTEND:20261222T153000Z', 'SUMMARY:New'));
    const t = performance.now();
    expect(events(text, me, FROM, FROM + 7 * 24 * HOUR)).toHaveLength(1);
    expect(performance.now() - t).toBeLessThan(1500);
  });
  it('is refused when it only says when somebody is busy, in other languages too', async () => {
    const at = [`DTSTART:${stamp(now + HOUR)}`, `DTEND:${stamp(now + 2 * HOUR)}`];
    const busy = [entry('UID:1', ...at, 'SUMMARY:Busy'), entry('UID:2', ...at, 'SUMMARY;LANGUAGE=de-DE:Mit Vorbehalt'), entry('UID:3', ...at)];
    expect(onlyBusy(ics(...busy))).toBe(true);
    expect(onlyBusy(ics())).toBe(false);
    expect(onlyBusy(ics(...busy, entry('UID:4', ...at, 'SUMMARY:Standup')))).toBe(false);
    expect(onlyBusy(ics(entry('UID:1', ...at, 'SUMMARY:Busy', 'ATTENDEE;CN=Tom Berg:mailto:tom@x.example')))).toBe(false);
    ms.ics = ics(...busy);
    const a = account();
    await a.connect(ms.link);
    expect(a.state).toMatchObject({ step: 'off', next: [], error: expect.stringMatching(/only says when you are busy/) });
    expect(existsSync(join(data, 'calendar.json'))).toBe(false);
  });
  it('is kept only once it works, and never in a log', async () => {
    const a = account();
    await a.connect('nonsense');
    expect(a.state).toMatchObject({ step: 'off', error: expect.stringMatching(/not a calendar link/) });
    ms.ics = '<html>';
    await a.connect(ms.link);
    expect(a.state).toMatchObject({ step: 'off', error: expect.stringMatching(/web page/) });
    ms.icsStatus = 404;
    await a.connect(ms.link);
    expect(a.state.error).toMatch(/does not work any more/);
    expect(existsSync(join(data, 'calendar.json'))).toBe(false);
    ms.icsStatus = 200;
    ms.ics = ics(entry('UID:1', `DTSTART:${stamp(now + HOUR)}`, `DTEND:${stamp(now + 2 * HOUR)}`, 'SUMMARY:From the link'));
    await a.connect(ms.link);
    expect(a.state).toMatchObject({ step: 'on', way: 'link', who: 'sam@northwind.example', next: [{ title: 'From the link' }] });
    const b = account();
    await b.start();
    expect(b.state.next).toHaveLength(1);
    expect(readFileSync(join(data, 'calendar.json'), 'utf8') + readFileSync(join(data, 'calendar.log'), 'utf8')).not.toMatch(/127\.0\.0\.1/);
  });
});
