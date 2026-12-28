// Before a meeting: the card on the home page, and the brief that it opens. The calendar is connected in the same window.

import type { Before, Brief, OpenTask, Person } from '../brief/brief';
import type { CalendarState } from '../main/calendar';
import { ownerLabel } from '../minutes/minutes';
import { el } from './el';
import { face, faces } from './faces';
import { inWords, Ring } from './ring';
import type { Bridge } from './state';
import { day, names, time } from './when';

interface Ways {
  calendar: Bridge['calendar'];
  /** open this past meeting */
  open(dir: string): void;
}
/** more than this and the list gets longer only when asked */
const FEW_TASKS = 5;
const FEW_PEOPLE = 6;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const REPLY = { yes: '', maybe: 'Maybe', no: 'Not coming' };
const NEW = 'No recorded meeting yet';

/** what is worth knowing, in a few words */
export function gist(b: Brief): string {
  const open = b.tasks.filter((t) => !t.done).length;
  if (open) return plural(open, 'open task');
  return b.last ? `Last time ${ago(b.last)}` : (b.people.length ? `With ${names(b.people.map((p) => p.name))}` : 'Nothing from earlier meetings');
}
/** "yesterday", "Wednesday" within the last week, or "Dec 9" */
function short(ms: number): string {
  const d = day(ms);
  if (d === 'Today' || d === 'Yesterday') return d.toLowerCase();
  return Date.now() - ms < 6 * 86_400_000 ? d.split(',')[0] : new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
const ago = (m: Before) => `${/^[a-z]/.test(short(m.startedAt)) ? '' : 'on '}${short(m.startedAt)}`;
const when = (b: Pick<Brief, 'start'>) => `${day(b.start)}, ${time(b.start)}`;

export class Briefs {
  private state?: CalendarState;
  /** which meeting; null: the next one */
  private id: string | null = null;
  private setup = false;
  private key = '';
  private cardKey = '';
  private allTasks = false;
  private allPeople = false;
  private readonly ring = new Ring();
  private readonly cardRing = new Ring();
  private readonly body: HTMLElement;
  private readonly link = el('input', '', '') as HTMLInputElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly card: HTMLButtonElement,
    private readonly connect: HTMLButtonElement,
    private readonly ways: Ways,
  ) {
    this.body = box.querySelector('.body')!;
    Object.assign(this.link, { type: 'text', inputMode: 'url', placeholder: 'https://…/basic.ics', spellcheck: false, autocomplete: 'off', maxLength: 4000 });
    card.onclick = () => this.open(null);
    connect.onclick = () => this.open(null, true);
    box.onclose = () => ways.calendar('cancel');
    setInterval(() => this.tick(), 5000);
  }

  open(id: string | null, setup = false): void {
    this.id = id;
    this.setup = setup;
    this.allTasks = this.allPeople = false;
    void this.ways.calendar('look');
    if (!this.box.open) this.box.showModal();
    this.box.scrollTop = 0;
    this.key = '';
    if (this.state) this.draw(this.state);
    this.box.querySelector<HTMLElement>('.close')!.focus();
  }
  close(): void {
    this.box.close();
  }

  /** home: the home page is on the screen */
  show(s: CalendarState, home: boolean): void {
    this.state = s;
    const next = s.next[0];
    this.card.hidden = !home || !next;
    const label = { off: 'Connect your calendar', waiting: 'Waiting for your browser', reading: 'Reading your calendar', on: s.error ? 'Calendar problem' : 'Connected' }[s.step];
    if (this.connect.textContent !== label) this.connect.textContent = label;
    if (next) this.onHome(next);
    this.draw(s);
  }

  private tick(): void {
    const next = this.state?.next[0];
    if (next && !this.card.hidden) this.onHome(next);
    const b = this.chosen();
    if (b && this.box.open) this.ring.set(b.start);
  }

  private onHome(b: Brief): void {
    this.cardRing.set(b.start);
    const key = JSON.stringify([b.id, b.title, b.start, b.people.map((p) => p.name), gist(b), inWords(b.start)]);
    if (key === this.cardKey) return;
    this.cardKey = key;
    this.card.ariaLabel = `Next: ${b.title}, ${inWords(b.start)}, ${when(b)}. ${gist(b)}. Open the brief`;
    this.card.replaceChildren(this.cardRing.box, el('span', 'about', '', el('span', 'title', b.title), el('span', 'facts', `${time(b.start)} · ${gist(b)}`)), faces(b.people.map((p) => p.name), 3));
  }

  private chosen(): Brief | undefined {
    const next = this.state?.next ?? [];
    return next.find((b) => b.id === this.id) ?? next[0];
  }

  private draw(s: CalendarState): void {
    if (!this.box.open) return;
    const b = this.chosen();
    const setup = this.setup || !b;
    const key = JSON.stringify([new Date().toDateString(), setup, setup ? [s.step, s.way, s.microsoft, s.who, s.error, s.kept, s.tell, !!b] : [s.next, b.id], this.allTasks, this.allPeople]);
    if (key === this.key) return;
    this.key = key;
    const typed = document.activeElement === this.link;
    const at = this.box.scrollTop;
    const ticked = (document.activeElement as HTMLElement | null)?.dataset.tick;
    this.body.replaceChildren(...(setup ? this.calendar(s, !!b) : this.brief(b, s.next)));
    this.box.scrollTop = at;
    if (typed) this.link.focus();
    // the box that was just ticked is a new one now
    if (ticked) this.body.querySelector<HTMLElement>(`[data-tick="${CSS.escape(ticked)}"]`)?.focus();
  }
  private redraw(): void {
    if (this.state) this.draw(this.state);
  }

  private brief(b: Brief, next: readonly Brief[]): Node[] {
    this.ring.set(b.start);
    const title = el('h2', '', b.title);
    title.id = 'brief-title';
    return [
      el('div', 'top', '', this.ring.box, el('div', '', '', title, el('p', '', `${when(b)} to ${time(b.end)}`))),
      ...(b.people.length ? [this.people(b.people)] : []),
      ...this.last(b),
      ...this.tasks(b),
      ...(next.length > 1 ? [el('h3', '', 'Coming up'), el('div', 'later', '', ...next.map((n) => this.chip(n, n === b)))] : []),
      el('p', 'end', '', this.button('link', 'Calendar settings', () => {
        this.setup = true;
        this.redraw();
      })),
    ];
  }

  private people(all: readonly Person[]): HTMLElement {
    const some = this.allPeople || all.length <= FEW_PEOPLE + 1 ? all : all.slice(0, FEW_PEOPLE);
    const row = (p: Person, i: number) => {
      const facts = [p.reply ? REPLY[p.reply] : '', p.met ? `Met ${ago(p.met)}` : NEW].filter(Boolean).join(' · ');
      const inside = [face(p.name, i), el('span', 'name', p.name), el('span', 'facts', facts)];
      const { met } = p;
      if (!met) return el('li', p.reply === 'no' ? 'off' : '', '', el('span', 'one', '', ...inside));
      const open = el('button', 'one', '', ...inside);
      open.title = `Open ${met.title ?? 'the meeting'}, ${day(met.startedAt)}`;
      open.onclick = () => this.go(met.dir);
      return el('li', p.reply === 'no' ? 'off' : '', '', open);
    };
    return el('ul', 'guests', '', ...some.map(row), ...(some.length < all.length ? [el('li', '', '', this.button('quiet', `${all.length - some.length} more`, () => {
      this.allPeople = true;
      this.redraw();
    }))] : []));
  }

  private last(b: Brief): Node[] {
    const { last } = b;
    if (!last) return [el('div', 'last none', '', el('h3', '', 'Last time'), el('p', '', b.people.length ? 'Nothing recorded with these people yet. After this meeting, the next brief will have it.' : 'No earlier meeting has this name.'))];
    const open = this.button('quiet', 'Open that meeting', () => this.go(last.dir));
    const from = `${last.same === 'people' ? `${last.title ?? 'A meeting'} with the same people, ` : ''}${day(last.startedAt)}`;
    return [el('div', 'last', '', el('h3', '', 'Last time', el('span', '', from.charAt(0).toUpperCase() + from.slice(1))), ...(last.summary ? [el('p', 'gist', last.summary)] : []), ...(last.decisions.length ? [el('ul', '', '', ...last.decisions.map((d) => el('li', '', d)))] : []), open)];
  }

  private tasks(b: Brief): Node[] {
    if (!b.tasks.length) return b.last ? [el('h3', '', 'Still open'), el('p', 'none', 'No open tasks.')] : [];
    const some = this.allTasks || b.tasks.length <= FEW_TASKS + 1 ? b.tasks : b.tasks.slice(0, FEW_TASKS);
    const more = b.tasks.length - some.length;
    return [el('h3', '', 'Still open'), el('ul', 'open', '', ...some.map((t) => this.task(t, b))), ...(more ? [this.button('quiet more', `Show ${more} more`, () => {
      this.allTasks = true;
      this.redraw();
    })] : [])];
  }
  private task(t: OpenTask, b: Brief): HTMLElement {
    const tick = el('input', '', '') as HTMLInputElement;
    tick.type = 'checkbox';
    tick.checked = t.done;
    tick.dataset.tick = `${t.dir} ${t.task}`;
    tick.onchange = () => void this.ways.calendar('done', { dir: t.dir, task: t.task, done: tick.checked });
    const hue = b.people.findIndex((p) => p.name === t.owner);
    const who = el('span', `by${t.owner === 'You' ? ' me' : ''}`, ownerLabel(t.owner));
    if (hue >= 0) who.dataset.hue = String(hue % 4);
    return el('li', t.done ? 'done' : '', '', el('label', '', '', tick, el('span', 'what', t.text), el('span', 'facts', '', who, el('span', '', [t.due, `from ${short(t.startedAt)}`].filter(Boolean).join(', ')))));
  }

  private chip(n: Brief, on: boolean): HTMLElement {
    const c = el('button', '', '', el('span', 'at', `${day(n.start) === 'Today' ? '' : `${new Date(n.start).toLocaleDateString('en-US', { weekday: 'short' })} `}${time(n.start)}`), el('span', 'title', n.title));
    c.ariaPressed = String(on);
    c.onclick = () => this.open(n.id);
    return c;
  }

  /** where the calendar is connected, and what is done with it */
  private calendar(s: CalendarState, back: boolean): Node[] {
    const title = el('h2', '', s.step === 'on' ? 'Your calendar' : 'Know who you meet, before you meet');
    title.id = 'brief-title';
    const problem = el('p', 'problem', s.error ?? '');
    problem.role = 'alert';
    const error = s.error ? [problem] : [];
    if (s.step === 'reading') return [title, el('p', '', 'Reading your calendar.'), Object.assign(el('progress', '', ''), { ariaLabel: 'Reading your calendar' })];
    if (s.step === 'waiting')
      return [title, el('p', '', 'Sign in on the page that opened in your browser. This window goes on by itself.'), el('div', 'acts', '', this.button('quiet', 'Open the page again', () => void this.ways.calendar('page')), this.button('quiet', 'Cancel', () => void this.ways.calendar('cancel')))];
    if (s.step === 'on') {
      const tell = el('input', '', '') as HTMLInputElement;
      Object.assign(tell, { type: 'checkbox', role: 'switch', checked: s.tell });
      tell.onchange = () => void this.ways.calendar('tell', tell.checked);
      return [
        title,
        el('p', '', s.who ? `Connected as ${s.who}. OpenDebrief only reads it.` : 'Connected. OpenDebrief only reads it.'),
        ...error,
        ...(s.kept ? [] : [el('p', '', 'This computer has no safe place for the connection, so you connect again after closing the app.')]),
        el('label', 'wish switch', '', el('span', '', 'Show the brief 5 minutes before', el('small', '', 'A small card at the bottom of the screen')), tell),
        el('div', 'acts', '', ...(back ? [this.button('do', 'Back to the brief', () => this.open(null))] : []), this.button('quiet', 'Disconnect', () => void this.ways.calendar('off'))),
      ];
    }
    const form = el('form', '', '', el('label', '', 'Private calendar link', this.link), el('button', s.microsoft ? 'quiet' : 'do', 'Connect')) as HTMLFormElement;
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!this.link.value.trim()) return;
      void this.ways.calendar('link', this.link.value).then(() => {
        // a link opens the calendar for anybody, so it doesn't stay on the screen
        if (this.state?.step === 'on') this.link.value = '';
      });
    };
    const how = (name: string, ...steps: string[]) => el('details', '', '', el('summary', '', name), ...steps.map((x) => el('p', '', x)));
    return [
      title,
      el('p', '', 'Before each meeting you see who comes, what you discussed last time and which tasks are still open. Connect your calendar once.'),
      ...error,
      ...(s.microsoft ? [this.microsoft(), el('p', 'or', 'or')] : []),
      form,
      how('Where to find it in Google Calendar', 'On calendar.google.com, open Settings, choose your calendar on the left, and copy “Secret address in iCal format”. Your company can have turned this off.'),
      how('Where to find it in Outlook', 'On outlook.office.com, open Settings, Calendar, Shared calendars. Under “Publish a calendar” choose “Can view all details”, publish, and copy the ICS link. “Can view titles and locations” works too, but doesn’t say who comes.',
        `Is “Can view when I’m busy” the only choice? Then your company keeps the titles private, and that link is no use here. ${s.microsoft ? 'Sign in with Microsoft instead, or ask' : 'Ask'} your IT to allow “all details” for published calendars. Everything else in OpenDebrief works without a calendar.`),
      el('p', 'fine', 'Your calendar is read by this computer only. Treat the link like a password: whoever has it can read your calendar.'),
    ];
  }
  private microsoft(): HTMLElement {
    const b = this.button('do microsoft', '', () => void this.ways.calendar('signIn'));
    b.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M0 0h7.5v7.5H0zM8.5 0H16v7.5H8.5zM0 8.5h7.5V16H0zM8.5 8.5H16V16H8.5z"/></svg>';
    b.append(el('span', '', 'Sign in with Microsoft', el('small', '', 'Work or personal account, with your company’s single sign-on')));
    return b;
  }

  private go(dir: string): void {
    this.box.close();
    this.ways.open(dir);
  }
  private button(cls: string, label: string, act: () => void): HTMLButtonElement {
    const b = el('button', cls, label) as HTMLButtonElement;
    b.type = 'button';
    b.onclick = act;
    return b;
  }
}
