// All meetings: a search field, the choice of a person and a time, and below them a long list by week and month, or
// what the search found. The sidebar shows the newest of them, or the first that the search found.

import type { Results } from '../find/find';
import type { PastMeeting } from '../main/history';
import { el } from './el';
import { faces } from './faces';
import { Found } from './find';
import { icon } from './icons';
import { menu } from './menu';
import { date, day, length, names, period, time } from './when';

const NOTHING = { some: '', none: 'Nothing was heard', missing: 'No transcript, only the sound' };
/** names to choose from; the ones met most often come first */
const MOST_NAMES = 40;
/** so many rows are drawn at once; the rest follow while scrolling */
const AT_ONCE = 80;
export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

interface Ways {
  /** open this meeting, at a line of its transcript or with its summary */
  open(dir: string, at: number | 'summary' | null): void;
  /** only: just in these meetings */
  search(query: string, only: string[] | null): void;
  ask(question: string): void;
}

export class Past {
  private meetings: readonly PastMeeting[] = [];
  private person = '';
  private when = '';
  private key = '';
  private drawn = AT_ONCE;
  private query = '';
  private readonly list: HTMLElement;
  private readonly count: HTMLElement;
  private readonly who: HTMLButtonElement;
  private readonly time: HTMLButtonElement;
  private readonly found: Found;

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Ways,
  ) {
    const find = <T extends HTMLElement>(what: string) => box.querySelector<T>(what)!;
    this.list = find('#past');
    this.count = find('.count');
    this.who = find('#person');
    this.time = find('#period');
    this.found = new Found(find('#found'), ways);
    menu(this.who, () => this.choices(this.people(), this.person, 'Anyone', (p) => (this.person = p)));
    menu(this.time, () => this.choices(this.periods(), this.when, 'Any time', (p) => (this.when = p)));
    find('.count button').onclick = () => {
      this.reset();
      ways.search('', null);
      this.draw();
    };
    const scroll = find('.scroll');
    scroll.onscroll = () => {
      if (scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight - 600 || this.drawn >= this.kept().length) return;
      this.drawn += AT_ONCE;
      this.draw();
    };
  }

  /** the folders of the meetings that fit the person and the time, or null for all of them */
  get only(): string[] | null {
    return this.person || this.when ? this.kept().map((m) => m.dir) : null;
  }

  /** anyone, at any time */
  reset(): void {
    this.person = this.when = '';
  }

  set(meetings: readonly PastMeeting[]): void {
    this.meetings = meetings;
    // the last meeting with this person, or in this month, can have been deleted
    if (this.person && !this.people().includes(this.person)) this.person = '';
    if (this.when && !this.periods().includes(this.when)) this.when = '';
  }

  show(query: string, results: Results | null): void {
    this.query = query.trim();
    const looking = !!this.query;
    this.list.hidden = looking;
    this.found.show(looking ? results : null, this.query);
    const n = looking ? (results ? results.meetings.length + results.more : 0) : this.kept().length;
    this.count.hidden = !(looking || this.person || this.when) || (looking && !results);
    const text = looking && results?.partly && n ? `No meeting has all of these words. ${plural(n, 'meeting')} with some of them` : plural(n, 'meeting');
    if (this.count.firstChild!.textContent !== text) this.count.firstChild!.textContent = text;
    this.draw();
  }

  private kept(): readonly PastMeeting[] {
    return this.meetings.filter((m) => (!this.person || m.people.includes(this.person)) && (!this.when || period(m.startedAt) === this.when || month(m.startedAt) === this.when));
  }
  private people(): string[] {
    const n = new Map<string, number>();
    for (const m of this.meetings) for (const p of m.people) if (p !== 'You' && !/^Speaker \d+$/.test(p)) n.set(p, (n.get(p) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MOST_NAMES).map(([p]) => p);
  }
  private periods(): string[] {
    const weeks = ['This week', 'Last week'].filter((w) => this.meetings.some((m) => period(m.startedAt) === w));
    return [...weeks, ...new Set(this.meetings.map((m) => month(m.startedAt)))];
  }
  private choices(all: string[], now: string, any: string, set: (value: string) => void) {
    return ['', ...all].map((value) => ({
      label: value || any,
      on: value === now,
      act: () => {
        set(value);
        if (this.query) this.ways.search(this.query, this.only);
        this.box.querySelector('.scroll')!.scrollTop = 0;
        this.draw();
      },
    }));
  }

  private draw(): void {
    // the day is part of it, because "Today" is over at midnight
    const key = JSON.stringify([new Date().toDateString(), this.meetings, this.person, this.when, this.drawn, this.query !== '']);
    if (key === this.key) return;
    this.key = key;
    for (const [b, now, any] of [[this.who, this.person, 'Anyone'], [this.time, this.when, 'Any time']] as const) {
      b.firstElementChild!.textContent = now || any;
      b.classList.toggle('chosen', !!now);
    }
    const none = !this.meetings.length;
    this.box.classList.toggle('none', none);
    if (none) return this.list.replaceChildren(el('div', 'blank', '', icon('wave'), el('h2', '', 'No meetings yet'), el('p', '', 'Each meeting you record appears here, with its summary and transcript.')));
    if (this.query) return;
    const kept = this.kept();
    this.count.hidden = !(this.person || this.when);
    this.count.firstChild!.textContent = plural(kept.length, 'meeting');
    const groups = Map.groupBy(kept.slice(0, this.drawn), (m) => period(m.startedAt));
    this.list.replaceChildren(...(kept.length ? [...groups].map(([name, list]) => el('section', '', '', el('h2', '', name), ...list.map((m) => this.row(m)))) : [el('p', 'blank', 'No meeting with this person in this time.')]));
  }

  private row(m: PastMeeting): HTMLElement {
    const what = m.title ?? (NOTHING[m.text] || m.about);
    const more = m.title ? NOTHING[m.text] || m.about : '';
    const b = el(
      'button',
      'meeting',
      '',
      el('span', 'day', date(m.startedAt), el('small', '', time(m.startedAt))),
      el('span', 'about', '', el('span', `${m.title ? 'title' : m.text === 'some' ? '' : 'nothing'}`, what), ...(more ? [el('span', 'more', more)] : [])),
      faces(m.people, 3),
      el('span', 'long', m.text === 'some' ? length(m.lengthMs) : ''),
    );
    b.title = [day(m.startedAt), names(m.people)].filter(Boolean).join('\n');
    b.onclick = () => this.ways.open(m.dir, null);
    return b;
  }
}
/** "December", or "December 2025" when it was another year */
const month = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'long', ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });

/** how many of the newest meetings stand in the sidebar, and how many of those that were found */
const NEAR = 8;
const FIRST = 5;

/** The part of the sidebar between its pages and the settings. */
export class Near {
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Pick<Ways, 'open' | 'ask'> & { all(): void },
  ) {}

  /** results: what the search found, or null while nothing is looked for. now: the folder of the meeting in the window */
  show(meetings: readonly PastMeeting[], query: string, results: Results | null, now: string | null): void {
    query = query.trim();
    const some = meetings.slice(0, NEAR);
    const key = JSON.stringify([new Date().toDateString(), query ? [query, results] : some, now]);
    if (key === this.key) return;
    this.key = key;
    if (!query) {
      const days = Map.groupBy(some, (m) => day(m.startedAt).split(',')[0]);
      return this.box.replaceChildren(...[...days].map(([name, list]) => el('section', '', '', el('h3', '', name), ...list.map((m) => this.item(m.dir, m.title ?? (NOTHING[m.text] || m.about), '', null, now)))));
    }
    if (!results) return;
    const n = results.meetings.length + results.more;
    const found = results.meetings.slice(0, FIRST).map((m) => {
      const h = m.hits[0];
      return this.item(m.dir, m.title ?? `${day(m.startedAt)}, ${time(m.startedAt)}`, `${date(m.startedAt)}${h ? `: ${h.text}` : `, ${names(m.people)}`}`, h ? (h.line ?? 'summary') : null, now);
    });
    const ask = el('button', 'link', `Ask “${query}”`);
    ask.onclick = () => this.ways.ask(query);
    const all = el('button', 'link', `See all ${n} meetings`);
    all.onclick = () => this.ways.all();
    this.box.replaceChildren(...found, ...(n > FIRST ? [all] : []), ...(n ? [] : [el('p', '', 'No meeting has these words.'), ask]));
  }

  private item(dir: string, title: string, more: string, at: number | 'summary' | null, now: string | null): HTMLElement {
    const b = el('button', 'near', '', el('span', 'title', title), ...(more ? [el('span', 'more', more)] : []));
    b.title = title;
    if (dir === now) b.ariaCurrent = 'page';
    b.onclick = () => this.ways.open(dir, at);
    return b;
  }
}
