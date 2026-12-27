// What to know before a meeting: who comes, what was said the last time, and which tasks are still open. All of it is looked up in
// the meetings on this computer. No model and no files in here.

import type { Event, Guest } from '../calendar/event';
import { plainName } from '../calendar/event';
import type { Minutes, Task } from '../minutes/minutes';
import { norm } from '../names/attribute';

/** a meeting that was recorded */
export interface Past {
  dir: string;
  startedAt: number;
  title: string | null;
  /** everyone else who was there, as far as the app knows */
  people: string[];
  /** how it began, for a meeting without a summary */
  about: string;
  minutes: Minutes | null;
  /** for each task, whether it is done */
  done: boolean[];
}
export interface Before {
  dir: string;
  title: string | null;
  startedAt: number;
}
export interface Person extends Guest {
  /** the last meeting with them; null: none that was recorded */
  met: Before | null;
}
export interface OpenTask extends Before {
  /** which of that meeting's tasks, counted from 0 */
  task: number;
  text: string;
  owner: string | null;
  due: string | null;
  done: boolean;
}
export interface Brief {
  id: string;
  title: string;
  start: number;
  end: number;
  people: Person[];
  /** the last meeting of the same name, or else with the same people */
  last: (Before & { same: 'title' | 'people'; summary: string; decisions: string[] }) | null;
  tasks: OpenTask[];
}

const DAY = 86_400_000;
/** a task that nobody has ticked for longer than this is more likely forgotten than open */
const OPEN_DAYS = 45;
/** in a big meeting, what each guest promised elsewhere is no news to anybody */
const FEW = 8;
const MOST_DECISIONS = 4;

/** a title to compare: "Sprint 9 planning" follows "Sprint 8 planning" */
const row = (title: string): string => title.normalize('NFKC').toLocaleLowerCase().replace(/^((re|fw|fwd|aw|wg):\s*)+/, '').replace(/[\p{N}\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();
/** names that many different meetings have */
const COMMON = /^(|(weekly |daily |quick |team |monthly )?(meeting|call|sync|catch up|catchup|check in|chat|standup|stand up|one on one|touch base|weekly|daily|interview|intro|meeting without a title))$/;

const key = (name: string) => norm(plainName(name));
const place = ({ dir, title, startedAt }: Past): Before => ({ dir, title, startedAt });

/** Why this meeting belongs to the coming one, if it does. met: all of a few guests were there, but it was about something else */
function kin(event: Event, guests: ReadonlySet<string>, p: Past): 'title' | 'people' | 'met' | null {
  const there = new Set(p.people.map(key));
  const both = [...there].filter((n) => guests.has(n)).length;
  const known = there.size > 0 && guests.size > 0;
  if (p.title && row(p.title) === row(event.title) && (both > 0 || (!known && !COMMON.test(row(event.title))))) return 'title';
  if (!both) return null;
  // the same circle: at least half of everybody was in both
  if (both / (there.size + guests.size - both) >= 0.5) return 'people';
  return guests.size <= 3 && both === guests.size && there.size <= FEW ? 'met' : null;
}

/** past: newest first */
export function brief(event: Event, past: readonly Past[], now = Date.now()): Brief {
  const guests = new Set(event.guests.map((g) => key(g.name)));
  const before = past.filter((p) => p.startedAt < event.start);
  const near = before.map((p) => ({ p, same: kin(event, guests, p) }));
  const last = near.find((x) => x.same === 'title') ?? near.find((x) => x.same === 'people') ?? near.find((x) => x.same === 'met');
  const tasks: OpenTask[] = [];
  const seen = new Set<string>();
  for (const { p, same } of near) {
    if (now - p.startedAt > OPEN_DAYS * DAY || !p.minutes) continue;
    p.minutes.tasks.forEach((t, i) => {
      const theirs = !!t.owner && guests.has(key(t.owner));
      // from other meetings, only what somebody who comes has to do
      if (same !== 'title' && same !== 'people' && !(theirs && guests.size <= FEW)) return;
      // the newest one counts: said again in the next meeting, it is still one task
      const id = `${t.owner ? key(t.owner) : ''} ${row(t.text)}`;
      if (seen.has(id)) return;
      seen.add(id);
      if (!p.done[i]) tasks.push({ ...place(p), task: i, text: t.text, owner: t.owner, due: t.due, done: false });
    });
  }
  const rank = (t: OpenTask) => (t.owner === 'You' ? 0 : t.owner && guests.has(key(t.owner)) ? 1 : 2);
  return {
    id: event.id,
    title: event.title,
    start: event.start,
    end: event.end,
    people: event.guests.map((g) => {
      const met = before.find((p) => p.people.some((n) => key(n) === key(g.name)));
      return { ...g, met: met ? place(met) : null };
    }),
    last: last ? { ...place(last.p), same: last.same === 'title' ? 'title' : 'people', summary: last.p.minutes?.summary || last.p.about, decisions: (last.p.minutes?.decisions ?? []).slice(0, MOST_DECISIONS).map((d) => d.text) } : null,
    tasks: tasks.sort((a, b) => rank(a) - rank(b) || b.startedAt - a.startedAt),
  };
}

/** a task that was ticked, by what it says and the line it comes from: a summary that is written again numbers its tasks anew */
export interface Mark {
  text: string;
  line: number;
}
export const isMark = (x: unknown): x is Mark => !!x && typeof (x as Mark).text === 'string' && Number.isInteger((x as Mark).line);
const same = (m: Mark, t: Task) => m.line === t.line && (m.text === t.text || row(m.text) === row(t.text));

/** Which tasks are done: ticked in the app, or by hand in minutes.md ("- [x] Send the plan (by Friday)") */
export function doneOf(tasks: readonly Task[], marks: readonly Mark[], markdown: string): boolean[] {
  const ticked = new Set([...markdown.matchAll(/^\s*[-*] \[[xX]\] (.+?)\s*$/gm)].map((m) => m[1]));
  return tasks.map((t) => marks.some((m) => same(m, t)) || ticked.has(`${t.text}${t.due ? ` (${t.due})` : ''}`));
}
/** the marks after this task was ticked, or its tick taken away */
export const marked = (marks: readonly Mark[], t: Task, done: boolean): Mark[] => [...marks.filter((m) => !same(m, t)), ...(done ? [{ text: t.text, line: t.line }] : [])];
