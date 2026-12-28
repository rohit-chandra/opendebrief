// The review of a meeting's tasks before any of them becomes a Jira ticket. Nothing is sent until the button is pressed.

import type { JiraState, Order } from '../main/jira';
import type { Minutes } from '../minutes/minutes';
import { dayOf } from '../jira/tickets';
import type { Board, Person, Project } from '../jira/jira';
import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { el } from './el';
import { Pick, type Item } from './pick';

export interface TicketWays {
  jira(what: 'load' | 'signIn' | 'page' | 'cancel' | 'signOut' | 'own' | 'agent'): void;
  set(what: 'site' | 'type' | 'project' | 'board' | 'sprint', value: string | number | Project | Board | null): void;
  projects(search: string): Promise<Project[]>;
  boards(search: string): Promise<Board[]>;
  people(search: string): Promise<Person[]>;
  match(names: string[]): Promise<Record<string, Person | null>>;
  create(dir: string, order: Order): void;
  open(task: number): void;
}
export interface Reviewed {
  dir: string;
  startedAt: number;
  minutes: Minutes;
  lines: readonly Line[];
}

interface Row {
  box: HTMLElement;
  on: HTMLInputElement;
  title: HTMLTextAreaElement;
  who: Pick;
  /** the person chose or cleared the name, so it is no longer filled in for them */
  touched: boolean;
  due: HTMLInputElement;
  problem: HTMLElement;
  made: HTMLButtonElement;
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const button = (cls: string, label: string, act: () => void): HTMLButtonElement => {
  const b = el('button', cls, label) as HTMLButtonElement;
  b.onclick = act;
  return b;
};
/** a list of options is no label: a press on one would press the field again */
const field = (label: string, control: HTMLElement): HTMLElement => el(control.className === 'pick' ? 'div' : 'label', 'field', '', el('span', '', label), control);

export class Tickets {
  private rows: Row[] = [];
  private meeting: Reviewed | null = null;
  private key = '';
  /** the project whose people the rows were filled in from */
  private matched = '';
  private state?: JiraState;
  private readonly project: Pick;
  private readonly site = el('select', '', '') as HTMLSelectElement;
  private readonly type = el('select', '', '') as HTMLSelectElement;
  private readonly board: Pick;
  private readonly sprint = el('select', '', '') as HTMLSelectElement;
  private readonly boardField: HTMLElement;
  private readonly sprintField = field('Sprint', this.sprint);
  /** what the choice of a board and a sprint means */
  private readonly place = el('p', 'fine', '');
  private readonly quote = el('input', '', '') as HTMLInputElement;
  private readonly go: HTMLButtonElement;
  private readonly account = el('p', 'account', '');
  private readonly siteField = field('Site', this.site);
  private readonly typeField = field('Kind of ticket', this.type);
  private readonly list = el('div', 'rows', '');
  private readonly note = el('div', 'note', '');
  private readonly form: HTMLElement;
  private readonly error: HTMLElement;
  private readonly heading: HTMLElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly ways: TicketWays,
  ) {
    this.project = new Pick('Project', null, async (s) => (await ways.projects(s)).map(shown), (i) => i && ways.set('project', { key: i.id, name: i.name }));
    this.board = new Pick('Board', 'No board', async (s) => (await ways.boards(s)).map(item), (i) => ways.set('board', i && { id: Number(i.id), name: i.name }));
    this.boardField = field('Board', this.board.box);
    this.sprint.onchange = () => ways.set('sprint', this.sprint.value ? Number(this.sprint.value) : null);
    this.site.onchange = () => ways.set('site', this.site.value);
    this.type.onchange = () => ways.set('type', this.type.value);
    this.quote.type = 'checkbox';
    this.quote.checked = true;
    this.go = button('do', '', () => this.create());
    this.heading = box.querySelector('h2')!;
    this.error = box.querySelector('.problem')!;
    this.form = el(
      'div',
      'form',
      '',
      this.account,
      el('div', 'fields', '', this.siteField, field('Project', this.project.box), this.typeField, this.boardField, this.sprintField),
      this.place,
      this.list,
      el('label', 'check', '', this.quote, el('span', '', 'Put the words that were said into each ticket')),
    );
    box.querySelector('.body')!.append(this.note, this.form);
    box.querySelector('.foot')!.append(this.go);
  }

  open(): void {
    this.box.showModal();
    this.box.scrollTop = 0;
    this.ways.jira('load');
    if (this.state) this.show(this.state, this.meeting);
  }

  show(s: JiraState, meeting: Reviewed | null): void {
    this.state = s;
    this.meeting = meeting;
    if (!this.box.open) return;
    if (!meeting) return this.box.close();
    const key = JSON.stringify([meeting.dir, meeting.minutes.tasks]);
    if (key !== this.key) {
      this.key = key;
      this.matched = '';
      this.rows = meeting.minutes.tasks.map((_, i) => this.row(meeting, i));
      this.list.replaceChildren(...this.rows.map((r) => r.box));
      s.tickets.forEach((t, i) => t && (this.rows[i].on.checked = false));
    }
    this.form.hidden = s.step !== 'in';
    this.note.hidden = s.step === 'in';
    this.notes(s);
    this.error.textContent = s.error ?? '';
    this.error.hidden = !s.error;
    const made = s.tickets.filter((t) => t?.key).length;
    this.heading.textContent = made && made === this.rows.length ? `${many(made, 'ticket')} in Jira` : 'Create Jira tickets';
    if (s.step === 'in') this.fill(s);
    else this.go.hidden = true;
  }

  private noted = '';
  /** what is shown until the account is ready */
  private notes(s: JiraState): void {
    const key = `${s.step} ${!!s.error} ${s.agent?.name} ${s.agent?.jira}`;
    if (key === this.noted) return;
    this.noted = key;
    const say = (title: string, more: string) => [el('h3', '', title), el('p', '', more)];
    const act = (...b: HTMLButtonElement[]) => el('div', 'acts', '', ...b);
    this.note.replaceChildren(
      ...(s.step === 'out'
        ? [
            ...say('Connect your Jira', 'Your browser opens Atlassian’s sign-in page. If your company uses single sign-on, such as a Microsoft work account, it takes you there. OpenDebrief never sees your password.'),
            ...(s.agent?.jira === false ? [el('p', 'fine', `${s.agent.name} has no Jira connection that works. Once it has one, it makes the tickets and you don’t sign in here.`)] : []),
            act(button('do', 'Sign in to Jira', () => this.ways.jira('signIn')), ...(s.agent && s.agent.jira !== false ? [button('quiet', `Let ${s.agent.name} do it`, () => this.ways.jira('agent'))] : [])),
            el('p', 'fine', 'Only the tickets you approve are sent. The recording and the transcript stay on this computer.'),
          ]
        : s.step === 'waiting'
          ? [...say('Finish signing in, in your browser', 'Choose your company’s site and allow access there. This goes on by itself.'), act(button('quiet', 'Open the page again', () => this.ways.jira('page')), button('quiet', 'Cancel', () => this.ways.jira('cancel')))]
          : s.error
            ? [...say('Jira can’t be read', ''), act(button('do', 'Try again', () => this.ways.jira('load')), button('quiet', 'Sign out', () => this.ways.jira('signOut')))]
            : [...say(s.agent && s.agent.jira === null ? `Looking for Jira in ${s.agent.name}` : 'Reading your Jira projects', ''), el('progress', '', '')]),
    );
  }

  private fill(s: JiraState): void {
    const busy = s.sending.length > 0;
    const account = s.via ? `${s.via} creates these with its own Jira connection. ` : `${s.me ? `Signed in as ${s.me.name}` : 'Signed in'}${s.site ? `, ${s.site.name}` : ''}.${s.kept ? '' : ' This computer has no safe place for the sign-in, so you sign in again next time.'} `;
    if (this.account.firstChild?.textContent !== account) this.account.replaceChildren(document.createTextNode(account), s.via ? button('link', 'Sign in here instead', () => this.ways.jira('own')) : button('link', 'Sign out', () => this.ways.jira('signOut')), ...(!s.via && s.agent ? [document.createTextNode(' '), button('link', `Let ${s.agent.name} do it`, () => this.ways.jira('agent'))] : []));
    this.project.input.placeholder = s.via ? 'Its key or name, such as PAY' : 'Type to search';
    this.project.free = !!s.via;
    for (const r of this.rows) r.who.free = !!s.via;
    this.siteField.hidden = s.sites.length < 2;
    options(this.site, s.sites.map((x) => [x.id, x.name]), s.site?.id);
    options(this.type, s.types.map((t) => [t, t]), s.type);
    this.typeField.hidden = !s.types.length;
    this.project.set(s.project && shown(s.project));
    this.boardField.hidden = !s.boards.length && !s.board;
    this.board.set(s.board && item(s.board));
    this.sprintField.hidden = !s.sprints;
    if (s.sprints) options(this.sprint, [['', 'Backlog, no sprint'], ...s.sprints.map((x): [string, string] => [String(x.id), x.active ? `${x.name} (running)` : x.name])], String(s.sprint?.id ?? ''));
    const place = !s.board ? '' : s.reading ? 'Reading the board’s sprints' : !s.sprints ? 'This board has no sprints. New tickets show on it if they match its filter.' : s.sprint?.active ? 'The tickets join the running sprint at once.' : s.sprint ? `The tickets wait in ${s.sprint.name}.` : 'The tickets wait in the backlog until someone plans them.';
    if (this.place.textContent !== place) this.place.textContent = place;
    this.place.hidden = !place;
    this.board.input.disabled = this.sprint.disabled = busy;
    this.site.disabled = this.type.disabled = this.project.input.disabled = this.quote.disabled = busy;
    const people = s.type ? `${s.via ?? s.site?.id} ${s.project?.key}` : '';
    if (people && people !== this.matched) {
      this.matched = people;
      void this.match();
    }
    this.rows.forEach((r, i) => {
      const t = s.tickets[i];
      const sending = s.sending.includes(i);
      const made = !!t?.key;
      const problem = s.problems[i] ?? (t && !made && !sending ? 'This was sent before, but Jira’s answer never came. Look in Jira before you send it again.' : '');
      // what went wrong is read before it is sent once more
      if (problem && r.problem.textContent !== problem && t && !made) r.on.checked = false;
      if (r.problem.textContent !== problem) r.problem.textContent = problem;
      r.problem.hidden = !problem;
      r.box.classList.toggle('made', made);
      r.box.classList.toggle('sending', sending);
      r.made.hidden = !made;
      if (made) {
        r.made.textContent = t.key;
        r.made.disabled = !t.url;
        r.made.ariaLabel = `Open ${t.key} in the browser`;
        r.on.checked = false;
      }
      r.on.disabled = r.title.disabled = r.due.disabled = r.who.input.disabled = busy || made;
    });
    this.count();
  }

  private count(): void {
    const s = this.state!;
    const n = this.rows.filter((r) => r.on.checked).length;
    const left = this.rows.filter((_, i) => !s.tickets[i]?.key).length;
    this.rows.forEach((r) => r.box.classList.toggle('off', !r.on.checked && !r.box.classList.contains('made')));
    this.go.hidden = !left;
    const blank = this.rows.some((r) => r.on.checked && !r.title.value.trim());
    this.go.textContent = s.sending.length ? `${s.via ? `${s.via} is creating` : 'Creating'} ${many(s.sending.length, 'ticket')}` : !s.project ? 'Choose a project' : !n ? 'Nothing is ticked' : blank ? 'A ticket needs a title' : `Create ${many(n, 'ticket')} in Jira`;
    this.go.disabled = !!s.sending.length || !s.type || s.reading || !n || blank;
    this.quote.parentElement!.hidden = !left;
  }

  /** Names from the call are filled in where Jira has exactly one such person. */
  private async match(): Promise<void> {
    const { meeting, matched, rows } = this;
    const owners = [...new Set(meeting!.minutes.tasks.flatMap((t) => (t.owner ? [t.owner] : [])))];
    for (const r of rows) if (!r.touched) r.who.set(null);
    const found = await this.ways.match(owners);
    if (matched !== this.matched || rows !== this.rows) return;
    meeting!.minutes.tasks.forEach((t, i) => {
      const p = t.owner ? found[t.owner] : null;
      if (p && !rows[i].touched) rows[i].who.set(p);
    });
  }

  private row(m: Reviewed, i: number): Row {
    const t = m.minutes.tasks[i];
    const l = m.lines[t.line];
    const on = el('input', '', '') as HTMLInputElement;
    on.type = 'checkbox';
    on.checked = true;
    on.ariaLabel = `Create a ticket for: ${t.text}`;
    on.onchange = () => this.count();
    const title = el('textarea', 'title', '') as HTMLTextAreaElement;
    title.value = t.text;
    title.rows = 1;
    title.maxLength = 255;
    title.spellcheck = false;
    title.ariaLabel = 'Title';
    title.oninput = () => {
      if (/\n/.test(title.value)) title.value = title.value.replace(/\s*\n\s*/g, ' ');
      this.count();
    };
    title.onkeydown = (e) => {
      if (e.key === 'Enter') e.preventDefault();
    };
    const due = el('input', '', '') as HTMLInputElement;
    due.type = 'date';
    due.value = dayOf(t.due, m.startedAt + (l?.startMs ?? 0)) ?? '';
    const row: Row = {
      box: el('article', 'row', ''),
      on,
      title,
      due,
      touched: false,
      who: new Pick('Assign to', 'Nobody yet', async (s) => this.ways.people(s), () => (row.touched = true)),
      problem: el('p', 'problem', ''),
      made: button('made', '', () => this.ways.open(i)),
    };
    row.problem.role = 'alert';
    row.box.append(
      on,
      title,
      row.made,
      el('div', 'fields', '', field('Assign to', row.who.box), field(t.due ? `Due, said as “${t.due}”` : 'Due', due)),
      el('p', 'said', t.owner ? '' : 'Nobody clearly took this. ', ...(l ? [el('q', '', l.text), document.createTextNode(` ${speakerLabel(l)}, ${clock(l.startMs)}`)] : [])),
      row.problem,
    );
    return row;
  }

  private create(): void {
    if (!this.meeting) return;
    const drafts = this.rows.flatMap((r, task) => (r.on.checked ? [{ task, title: r.title.value, assignee: r.who.value?.id ?? null, due: r.due.value || null }] : []));
    this.ways.create(this.meeting.dir, { drafts, quote: this.quote.checked });
  }
}

const item = (b: Board): Item => ({ id: String(b.id), name: b.name });
const shown = (p: Project): Item => ({ id: p.key, name: p.name, more: p.key === p.name ? undefined : p.key });

function options(select: HTMLSelectElement, all: [value: string, text: string][], chosen: string | null | undefined): void {
  if ([...select.options].map((o) => o.value).join('\n') !== all.map(([v]) => v).join('\n')) select.replaceChildren(...all.map(([v, t]) => new Option(t, v)));
  if (chosen !== null && chosen !== undefined && select.value !== chosen) select.value = chosen;
}
