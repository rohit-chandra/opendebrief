import { describe, expect, it } from 'vitest';
import { brief, doneOf, marked, type Past } from '../src/brief/brief';
import { guest, nameIn, others, plainName, type Event } from '../src/calendar/event';
import type { Task } from '../src/minutes/minutes';
import { minutesMarkdown } from '../src/minutes/minutes';
import { inWords, left } from '../src/ui/ring';
import { day } from '../src/ui/when';

const NOW = new Date(2026, 11, 22, 9, 50).getTime();
const DAY = 86_400_000;
const task = (text: string, owner: string | null, due: string | null = null, line = 0): Task => ({ text, owner, due, line });
const past = (title: string | null, days: number, people: string[], tasks: Task[] = [], done: number[] = []): Past => ({ dir: `/m/${title} ${days}`, startedAt: NOW - days * DAY, title, people, about: 'Hello everybody, shall we begin?', minutes: { title: title ?? 'x', summary: `About ${title}`, decisions: [{ text: 'We ship on Friday', line: 0 }], tasks }, done: tasks.map((_, i) => done.includes(i)) });
const event = (title: string, ...people: string[]): Event => ({ id: 'e1', title, start: NOW + 10 * 60_000, end: NOW + 40 * 60_000, guests: people.map((p) => guest(p, null, null)!) });
const about = (e: Event, ...p: Past[]) => brief(e, p, NOW);

describe('names', () => {
  it('are the same however a calendar writes them', () => {
    expect(plainName('Shah, Priya (Contoso)')).toBe('Priya Shah');
    expect(plainName('Priya Shah | Contoso')).toBe('Priya Shah');
    expect(plainName('Okafor, Jr.')).toBe('Okafor, Jr.');
    expect(guest('priya.shah@x.example', 'priya.shah@x.example', null)?.name).toBe('Priya Shah');
    expect(guest(null, 'info@x.example', null)?.name).toBe('info@x.example');
    expect(guest('', '', null)).toBeNull();
    expect(nameIn('p.shah@x.example')).toBeNull();
    expect(nameIn('ana-ruiz+work@x.example')).toBe('Ana Ruiz');
  });
  it('leave the user out, by name or address, and show nobody twice', () => {
    const all = [guest('Lee, Sam', 'sl@x.example', 'yes'), guest('S.', 'sam@x.example', null), guest('Tom Berg', 'tom@x.example', null), guest('Berg, Tom', 'tb@x.example', null)];
    expect(others(all, { names: ['Sam Lee'], emails: ['sam@x.example'] }).map((g) => g.name)).toEqual(['Tom Berg']);
  });
});

describe('the last time', () => {
  it('is the last meeting of the same name, also when it has a number', () => {
    const b = about(event('Sprint 9 planning', 'Priya Shah'), past('Lunch', 1, ['Priya Shah']), past('Sprint 8 planning', 7, ['Priya Shah', 'Tom Berg']), past('Sprint 7 planning', 14, ['Priya Shah']));
    expect(b.last).toMatchObject({ title: 'Sprint 8 planning', same: 'title', summary: 'About Sprint 8 planning', decisions: ['We ship on Friday'] });
  });
  it('is never one of the same name with other people', () => {
    expect(about(event('Weekly sync', 'Ana Ruiz'), past('Weekly sync', 1, ['Tom Berg'])).last).toBeNull();
    expect(about(event('Interview'), past('Interview', 1, ['Tom Berg'])).last).toBeNull();
    expect(about(event('Harbour project'), past('Harbour project', 1, [])).last).toMatchObject({ same: 'title' });
  });
  it('is otherwise the last one with the same people', () => {
    const b = about(event('Contract', 'Shah, Priya', 'Tom Berg'), past('All hands', 1, ['Priya Shah', 'A B', 'C D', 'E F', 'G H', 'I J', 'K L', 'M N', 'O P']), past('Numbers', 3, ['Priya Shah', 'Tom Berg', 'Ana Ruiz']));
    expect(b.last).toMatchObject({ title: 'Numbers', same: 'people' });
    expect(b.people.map((p) => p.met?.title)).toEqual(['All hands', 'Numbers']);
  });
  it('is nothing when nobody has met before, and never a meeting that comes later', () => {
    expect(about(event('Hello', 'Ken Ito'), past('Numbers', 3, ['Tom Berg']))).toMatchObject({ last: null, tasks: [], people: [{ name: 'Ken Ito', met: null }] });
    expect(about(event('Numbers', 'Tom Berg'), past('Numbers', -1, ['Tom Berg'])).last).toBeNull();
  });
  it('shows how a meeting without a summary began', () => {
    expect(about(event('Numbers', 'Tom Berg'), { ...past('Numbers', 3, ['Tom Berg']), minutes: null, done: [] }).last?.summary).toBe('Hello everybody, shall we begin?');
  });
});

describe('open tasks', () => {
  it('come from that row of meetings, yours first, and from elsewhere only what a guest has to do', () => {
    const b = about(
      event('Numbers', 'Tom Berg'),
      past('Launch', 1, ['Tom Berg', 'A B', 'C D', 'E F'], [task('Book the room', 'You'), task('Send the invoice', 'Berg, Tom')]),
      past('Numbers', 7, ['Tom Berg'], [task('Call the bank', null), task('Draft the budget', 'You'), task('Check the totals', 'Tom Berg')], [2]),
      past('Numbers', 80, ['Tom Berg'], [task('Too old', 'You')]),
    );
    expect(b.tasks.map((t) => t.text)).toEqual(['Draft the budget', 'Send the invoice', 'Call the bank']);
  });
  it('that came up again count once, as they were said last: done there is done', () => {
    const b = about(event('Numbers', 'Tom Berg'), past('Numbers', 7, ['Tom Berg'], [task('Draft the budget.', 'You', 'by Friday')]), past('Numbers', 14, ['Tom Berg'], [task('Draft the budget', 'You')]));
    expect(b.tasks).toMatchObject([{ due: 'by Friday', startedAt: NOW - 7 * DAY }]);
    expect(about(event('Numbers', 'Tom Berg'), past('Numbers', 7, ['Tom Berg'], [task('Draft the budget', 'You')], [0]), past('Numbers', 14, ['Tom Berg'], [task('Draft the budget', 'You')])).tasks).toEqual([]);
  });
  it('are ticked in the app or by hand in minutes.md', () => {
    const tasks = [task('Send the plan (draft)', 'You', 'by Friday'), task('Call the bank', null, null, 1), task('Call the bank', null, null, 2)];
    const lines = [0, 1, 2].map((i) => ({ track: 'me' as const, startMs: i * 1000, endMs: i * 1000 + 900, speaker: null, text: 'words' }));
    const md = minutesMarkdown({ title: 't', summary: 's', decisions: [], tasks }, lines);
    expect(doneOf(tasks, [], md)).toEqual([false, false, false]);
    expect(doneOf(tasks, [], md.replace('- [ ] Send', '- [x] Send').replaceAll('\n', '\r\n'))).toEqual([true, false, false]);
    const marks = marked([], tasks[1], true);
    expect(doneOf(tasks, marks, md)).toEqual([false, true, false]);
    expect(marked(marked(marks, tasks[1], true), tasks[1], false)).toEqual([]);
  });
});

it('the ring says how long it still takes', () => {
  expect(left(NOW + 12 * 60_000, NOW)).toMatchObject({ big: '12', small: 'min' });
  expect(left(NOW + 3 * 3_600_000, NOW)).toMatchObject({ big: '3', small: 'h', part: 0 });
  expect(left(NOW + DAY, NOW)).toMatchObject({ big: 'Wed', small: '' });
  expect(left(NOW - 1, NOW).big).toBe('now');
  expect(inWords(NOW + 60_000, NOW)).toBe('in 1 minute');
  expect(inWords(NOW + 3_600_000, NOW)).toBe('in 1 hour');
  expect(day(NOW + DAY, NOW)).toBe('Tomorrow');
});
