// The summary on the page of a finished meeting: what was decided, who has to do what, and how far the writing is.

import { isAgent } from '../agents/agents';
import type { Ticket } from '../jira/tickets';
import type { EmailState } from '../main/email';
import type { More, SummaryState } from '../main/minutes';
import { board, byPerson, highlightsOf, ownerLabel, styleNotes, styleOf, type Highlight, type Minutes, type Point, type StyleNote, type Task } from '../minutes/minutes';
import { LAYOUTS, type Heading, type Layout, type Style } from '../minutes/styles';
import { lineAt, type Note } from '../notes';
import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { el } from './el';
import { letter } from './email';
import { icon } from './icons';
import { sign } from './look';
import { agentName, progress } from './models';

interface Ways {
  again(): void;
  /** open the choice of models */
  choose(): void;
  /** write what this style still needs */
  style(style: Style): void;
  face(who: string): { text: string; me: boolean; hue: number };
  /** show this line of the transcript */
  source(line: number): void;
  /** review the tasks and make tickets of them */
  tickets(): void;
  /** read the follow-up email */
  email(): void;
  /** open the ticket of this task, counted from 0 */
  ticket(task: number): void;
  /** take this task off the list (off), or put a discarded one back. at: its place among those */
  move(at: number, task: Task, off: boolean): void;
}

const LEAVE_MS = 200;

export class Summary {
  private key = '';
  /** the list of discarded tasks is unfolded */
  private unfolded = false;
  private busy = false;
  /** what a keyboard goes on from, after the row it was on is gone */
  private next: { button: string; at: number } | null = null;
  /** the layout on the screen: a new one comes in with a movement, and the same one drawn again doesn't */
  private drawn = '';
  /** the meeting and the style on the screen: another one is read from the top */
  private about = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Ways,
  ) {}

  /** busy: tickets are being made of the tasks, so they stay as they are. titled: the window's own title is taken, so the meeting's goes on top of the summary */
  show(s: SummaryState, lines: readonly Line[], notes: readonly Note[], titled: boolean, corrected: boolean, tickets: readonly (Ticket | null)[], email: EmailState, busy: boolean): void {
    const m = s.meeting;
    const key = JSON.stringify([m, progress(s), s.using, s.error, lines.map(speakerLabel), notes, titled, corrected, tickets.map((t) => t?.key), email.on, email.draft?.opened, !!email.draft, busy]);
    if (key === this.key) return;
    this.key = key;
    this.busy = busy;
    const drawn = m?.step === 'done' ? `${m.minutes.title} ${styleOf(m.minutes)} ${!!styleNotes(m.minutes)}` : '';
    this.box.classList.toggle('fresh', drawn !== this.drawn);
    this.drawn = drawn;
    const about = m?.step === 'done' ? `${lines[0]?.startMs} ${m.minutes.title} ${styleOf(m.minutes)}` : '';
    if (about !== this.about) this.box.closest('#page')!.scrollTop = 0;
    this.about = about;
    this.box.replaceChildren(...(email.draft ? [letter(email.draft, this.ways.email)] : []), ...(m?.step === 'done' ? [] : this.noted(notes.map((n) => ({ ms: n.ms, note: n.text, text: null, line: lineAt(lines, n.ms) })), lines)), ...(m?.step === 'done' ? this.content(s, m, lines, titled, tickets) : [el('div', 'state', '', ...this.content(s, m, lines, titled, tickets))]), ...(corrected && m?.step === 'done' && s.using ? [this.say('You corrected a name', 'Tasks and texts with that name are changed. To have the whole summary made again from the corrected transcript, write it again.'), this.button('Write it again', this.ways.again)] : []));
    if (this.next) {
      const { button, at } = this.next;
      this.next = null;
      const left = this.box.querySelectorAll<HTMLElement>(button);
      (left[Math.min(at, left.length - 1)] ?? this.box.querySelector<HTMLElement>('.gone summary') ?? this.box).focus({ preventScroll: true });
    }
  }

  private content(s: SummaryState, m: SummaryState['meeting'], lines: readonly Line[], titled: boolean, tickets: readonly (Ticket | null)[]): Node[] {
    if (m?.step === 'done') return [...(titled ? [el('h2', '', m.minutes.title)] : []), ...this.minutes(m.minutes, m.more ?? null, s, lines, tickets)];
    if (m?.step === 'short') return [this.say('Too little was said to sum up.')];
    if (m?.step === 'failed') return [this.say('The summary could not be written.', m.why), this.button('Try again', this.ways.again), ...(isAgent(s.using) ? [this.button('Choose who writes it', this.ways.choose)] : [])];
    if (!s.using) {
      const about = this.say('Get a summary and the tasks for each person', 'A language model on this computer writes them, so nothing from the meeting leaves it. Or have your coding agent do it, such as OpenCode or Claude Code.');
      if (s.download) return [about, this.progress(progress(s)!, s.download.part)];
      return [about, ...(s.error ? [el('p', 'wrong', s.error)] : []), this.button('Choose who writes it', this.ways.choose)];
    }
    if (m?.step === 'none') return [this.say('No summary yet', isAgent(s.using) ? `${agentName(s.using)} writes it, and reads the whole transcript for that.` : 'It takes a few minutes, on this computer.'), this.button('Write the summary', this.ways.again)];
    const at = m?.step === 'writing' ? m : { part: 1, of: 1 };
    return [
      this.say(isAgent(s.using) ? `${agentName(s.using)} is writing the summary` : 'Writing the summary', 'This can take a few minutes. You can start another call: this waits until it is over.'),
      this.progress(at.of > 1 ? `Part ${at.part} of ${at.of}` : 'Reading the transcript', at.of > 1 ? (at.part - 1) / at.of : null),
    ];
  }

  private minutes(m: Minutes, more: More | null, s: SummaryState, lines: readonly Line[], tickets: readonly (Ticket | null)[]): Node[] {
    const layout = LAYOUTS[styleOf(m)];
    const notes = styleNotes(m);
    const out: Node[] = [el('section', 'panel highlights', '', el('h2', '', 'Key highlights'), el('ul', 'gist', '', ...highlightsOf(m).map((h) => this.highlight(h, lines))))];
    if (!notes) out.push(...this.coming(styleOf(m), more, s));
    else if (!layout.byPerson) out.push(...this.cards(layout, notes, lines));
    const left = m.tasks.some((_, i) => !tickets[i]?.key);
    const jira = el('button', 'jira', left ? 'Create Jira tickets' : 'Jira tickets');
    jira.onclick = this.ways.tickets;
    const gone = m.discarded ?? [];
    const todo: Node[] = [];
    todo.push(el('div', 'tasks', '', el('h2', '', layout.byPerson && notes ? 'Person by person' : 'Tasks'), ...(m.tasks.length ? [jira] : [])));
    const task = (t: Task) => el('li', '', '', el('p', 'what', t.text, ...(t.due ? [el('span', 'due', t.due)] : []), ...this.chip(m.tasks.indexOf(t), tickets)), this.source(t.line, lines), this.discard(m.tasks.indexOf(t), t));
    if (layout.byPerson && notes) {
      const people = board(m, notes, lines);
      if (!people.length) todo.push(el('p', 'none', 'Nothing was reported in this meeting.'));
      for (const p of people) {
        const [done, ...others] = layout.headings.map((h, i) => this.step(h.title, h.icon, p.notes[i].map((n) => this.note(n, lines))));
        todo.push(this.person(p.who, el('div', 'steps', '', ...done, ...this.step('Next', 'next', p.tasks.map(task)), ...others.flat())));
      }
    } else {
      if (!m.tasks.length)
        todo.push(gone.length ? this.nothing('No tasks left', 'You discarded every task from this meeting.') : this.nothing('No tasks to assign', 'OpenDebrief couldn’t find anything in this meeting that someone took on or was asked to do.'));
      for (const p of byPerson(m.tasks)) todo.push(this.person(p.owner, el('ul', '', '', ...p.tasks.map(task))));
    }
    if (gone.length) todo.push(this.gone(gone));
    out.push(el('section', `panel todo${layout.byPerson && notes ? ' board' : ''}`, '', ...todo));
    if (m.decisions.length) out.push(el('section', 'panel', '', el('h2', '', 'Decisions'), el('ul', 'decisions', '', ...m.decisions.map((d) => el('li', '', '', el('p', 'what', d.text), this.source(d.line, lines))))));
    out.push(...this.noted(m.points ?? [], lines));
    out.push(el('p', 'fine', `Written by ${m.by ? agentName(m.by) : 'a language model'}, which can be wrong. Press a quote to see where it was said.`));
    return out;
  }

  private discard(at: number, t: Task): HTMLElement {
    const b = el('button', 'toss', '') as HTMLButtonElement;
    b.append(icon('cross'));
    b.title = 'Discard this task';
    b.ariaLabel = `Discard the task: ${t.text}`;
    b.disabled = this.busy;
    b.onclick = () => void this.leave(b, at, t, true);
    return b;
  }

  /** discarded tasks, folded away under the others */
  private gone(tasks: readonly Task[]): HTMLElement {
    const rows = tasks.map((t, i) => {
      const b = el('button', 'back', 'Put back') as HTMLButtonElement;
      b.ariaLabel = `Put back the task: ${t.text}`;
      b.disabled = this.busy;
      b.onclick = () => void this.leave(b, i, t, false);
      return el('li', '', '', el('p', 'what', t.text, el('span', 'whose', ownerLabel(t.owner))), b);
    });
    const box = el('details', 'gone', '', el('summary', '', `${tasks.length} discarded ${tasks.length === 1 ? 'task' : 'tasks'}`), el('ul', '', '', ...rows)) as HTMLDetailsElement;
    box.open = this.unfolded;
    box.ontoggle = () => {
      if (box.open && !this.unfolded) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      this.unfolded = box.open;
    };
    return box;
  }

  /** The row folds up first, so that one sees which one went. */
  private async leave(b: HTMLButtonElement, at: number, t: Task, off: boolean): Promise<void> {
    if (b.disabled) return;
    b.disabled = true;
    const li = b.closest('li')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    li.style.overflow = 'hidden';
    const fold = li.animate([{ height: `${li.offsetHeight}px`, opacity: 1 }, { height: '0px', paddingTop: '0px', opacity: 0 }], { duration: still ? 0 : LEAVE_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
    await fold.finished;
    const button = off ? '.toss' : '.back';
    this.next = { button, at: [...this.box.querySelectorAll(button)].indexOf(b) };
    this.ways.move(at, t, off);
    // it is drawn again without the row. If it could not be done, the row comes back
    setTimeout(() => {
      if (!li.isConnected) return;
      this.next = null;
      fold.cancel();
      li.style.overflow = '';
      b.disabled = this.busy;
    }, 1000);
  }

  private nothing(title: string, more: string): HTMLElement {
    const mark = el('span', 'mark', '');
    mark.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12.6l4.4 4.4L19 7.4"/></svg>';
    return el('div', 'nothing', '', mark, el('div', '', '', el('h3', '', title), el('p', '', more)));
  }

  private person(who: string | null, has: HTMLElement): HTMLElement {
    const f = who ? this.ways.face(who) : { text: '–', me: false, hue: -1 };
    const face = el('span', 'face', f.text);
    face.ariaHidden = 'true';
    const person = el('section', `person${f.me ? ' me' : ''}`, '', face, el('h3', 'who', ownerLabel(who)), has);
    person.dataset.hue = String(f.hue);
    return person;
  }

  /** what one person has done, does next, or is stuck on */
  private step(title: string, icon: Heading['icon'] | 'next', items: HTMLElement[]): HTMLElement[] {
    if (!items.length) return [];
    const head = el('h4', '', '', sign(icon), document.createTextNode(title));
    head.dataset.icon = icon;
    return [head, el('ul', '', '', ...items)];
  }

  /** a card for each heading, and one line for those that nothing was said about */
  private cards(layout: Layout, notes: readonly StyleNote[][], lines: readonly Line[]): HTMLElement[] {
    const missing = layout.headings.filter((_, i) => !notes[i].length).map((h) => h.title.toLowerCase());
    const cards = layout.headings.flatMap((h, i) => (notes[i].length ? [this.card(h, el('ul', '', '', ...notes[i].map((n) => this.note(n, lines))))] : []));
    return [...(cards.length ? [el('div', 'cards', '', ...cards)] : []), ...(missing.length ? [el('p', 'none', `Nothing was found for: ${missing.join(', ')}.`)] : [])];
  }

  private card(h: Heading, has: HTMLElement): HTMLElement {
    const head = el('h2', '', '', sign(h.icon), document.createTextNode(h.title));
    head.dataset.icon = h.icon;
    return el('section', 'card', '', head, has);
  }

  private highlight(h: Highlight, lines: readonly Line[]): HTMLElement {
    const l = h.line === null ? undefined : lines[h.line];
    if (!l) return el('li', '', h.text);
    const b = el('button', 'at', clock(l.startMs));
    b.title = `${speakerLabel(l)}: “${l.text}”`;
    b.ariaLabel = `Show where this was said, at ${clock(l.startMs)}`;
    b.onclick = () => this.ways.source(h.line!);
    return el('li', '', `${h.text} `, b);
  }

  /** a note says nearly what the line said, so only who and when stand under it */
  private note(n: StyleNote, lines: readonly Line[]): HTMLElement {
    const l = lines[n.line];
    const li = el('li', '', '', el('p', 'what', n.text));
    if (!l) return li;
    const b = el('button', 'source', `${speakerLabel(l)}, ${clock(l.startMs)}`);
    b.title = `“${l.text}”`;
    b.onclick = () => this.ways.source(n.line);
    li.append(b);
    return li;
  }

  /** the empty cards of a style whose notes are being written, or why they are not */
  private coming(style: Style, more: More | null, s: SummaryState): HTMLElement[] {
    const { name, headings } = LAYOUTS[style];
    if (more?.step === 'failed') return [this.say(`The notes for “${name}” could not be written.`, more.why), this.button('Try again', () => this.ways.style(style))];
    if (!s.using) return [this.say(`“${name}” needs somebody to write it`, 'A language model on this computer, or your coding agent.'), ...(s.download ? [this.progress(progress(s)!, s.download.part)] : [this.button('Choose who writes it', this.ways.choose)])];
    const at = more?.step === 'writing' ? more : { part: 1, of: 1 };
    const label = el('p', 'none', at.of > 1 ? `Reading the meeting again: part ${at.part} of ${at.of}` : 'Reading the meeting again. This takes about a minute, and longer for a long call.');
    label.role = 'status';
    const cards = el('div', 'cards coming', '', ...headings.map((h) => this.card(h, el('div', 'lines', '', el('i', '', ''), el('i', '', ''), el('i', '', '')))));
    return [label, cards];
  }

  /** your notes: your own words as they were beside the call, and below them what was said about it */
  private noted(points: readonly Point[], lines: readonly Line[]): HTMLElement[] {
    if (!points.length) return [];
    const one = (p: Point) => el('li', p.text ? 'told' : '', '', el('p', 'chip', '', el('span', 'at', clock(p.ms)), el('span', '', p.note)), ...(p.text ? [el('p', 'about', p.text)] : []), this.source(p.line, lines));
    return [el('section', 'panel', '', el('h2', '', 'Your notes'), el('ul', 'noted', '', ...points.map(one)))];
  }

  private chip(task: number, tickets: readonly (Ticket | null)[]): HTMLElement[] {
    const key = tickets[task]?.key;
    if (!key) return [];
    const b = el('button', 'made', key);
    b.ariaLabel = `Open ${key} in Jira`;
    b.onclick = () => this.ways.ticket(task);
    return [b];
  }

  private source(line: number, lines: readonly Line[]): HTMLElement {
    const l = lines[line];
    if (!l) return el('span', '', '');
    const b = el('button', 'source', `“${l.text}”`, el('span', '', ` ${speakerLabel(l)}, ${clock(l.startMs)}`));
    b.onclick = () => this.ways.source(line);
    return b;
  }

  private say(title: string, more = ''): HTMLElement {
    return el('div', 'note', '', el('h2', '', title), ...(more ? [el('p', '', more)] : []));
  }

  private button(label: string, act: () => void): HTMLElement {
    const b = el('button', 'do', label);
    b.onclick = act;
    return b;
  }

  private progress(label: string, part: number | null): HTMLElement {
    const bar = el('progress', '', '') as HTMLProgressElement;
    if (part !== null) bar.value = part;
    bar.ariaLabel = label;
    return el('div', 'progress', '', el('p', '', label), bar);
  }
}
