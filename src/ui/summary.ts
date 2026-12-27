// The Summary tab of a finished meeting: what was decided, who has to do what, and how far the writing is.

import type { Ticket } from '../jira/tickets';
import type { EmailState } from '../main/email';
import type { SummaryState } from '../main/minutes';
import { byPerson, ownerLabel, type Minutes, type Point } from '../minutes/minutes';
import { lineAt, type Note } from '../notes';
import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { el } from './el';
import { letter } from './email';
import { progress } from './models';

interface Ways {
  again(): void;
  /** open the choice of models */
  choose(): void;
  face(who: string): { text: string; me: boolean; hue: number };
  /** show this line of the transcript */
  source(line: number): void;
  /** review the tasks and make tickets of them */
  tickets(): void;
  /** read the follow-up email */
  email(): void;
  /** have one drafted after each call */
  wantEmail(): void;
  /** open the ticket of this task, counted from 0 */
  ticket(task: number): void;
}

export class Summary {
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Ways,
  ) {}

  /** titled: the window's own title is taken, so the meeting's goes on top of the summary */
  show(s: SummaryState, lines: readonly Line[], notes: readonly Note[], titled: boolean, corrected: boolean, tickets: readonly (Ticket | null)[], email: EmailState): void {
    const m = s.meeting;
    const key = JSON.stringify([m, progress(s), s.using, s.error, lines.map(speakerLabel), notes, titled, corrected, tickets.map((t) => t?.key), email.on, email.draft?.opened, !!email.draft]);
    if (key === this.key) return;
    this.key = key;
    this.box.replaceChildren(...(email.draft ? [letter(email.draft, this.ways.email)] : []), ...(m?.step === 'done' ? [] : this.noted(notes.map((n) => ({ ms: n.ms, note: n.text, text: null, line: lineAt(lines, n.ms) })), lines)), ...this.content(s, m, lines, titled, tickets), ...(m?.step === 'done' && !email.on ? [this.offer()] : []), ...(corrected && m?.step === 'done' && s.using ? [this.note('You corrected a name', 'Tasks and texts with that name are changed. To have the whole summary made again from the corrected transcript, write it again.'), this.button('Write it again', this.ways.again)] : []));
  }

  private content(s: SummaryState, m: SummaryState['meeting'], lines: readonly Line[], titled: boolean, tickets: readonly (Ticket | null)[]): Node[] {
    if (m?.step === 'done') return [...(titled ? [el('h2', '', m.minutes.title)] : []), ...this.minutes(m.minutes, lines, tickets)];
    if (m?.step === 'short') return [this.note('Too little was said to sum up.')];
    if (m?.step === 'failed') return [this.note('The summary could not be written.', m.why), this.button('Try again', this.ways.again)];
    if (!s.using) {
      const about = this.note('Get a summary and the tasks for each person', 'A language model writes them on this computer, so nothing from the meeting leaves it. It is downloaded once.');
      if (s.download) return [about, this.progress(progress(s)!, s.download.part)];
      return [about, ...(s.error ? [el('p', 'wrong', s.error)] : []), this.button('Choose a summary model', this.ways.choose)];
    }
    if (m?.step === 'none') return [this.note('No summary yet', 'It takes a few minutes, on this computer.'), this.button('Write the summary', this.ways.again)];
    const at = m?.step === 'writing' ? m : { part: 1, of: 1 };
    return [
      this.note('Writing the summary', 'This can take a few minutes. You can start another call: this waits until it is over.'),
      this.progress(at.of > 1 ? `Part ${at.part} of ${at.of}` : 'Reading the transcript', at.of > 1 ? (at.part - 1) / at.of : null),
    ];
  }

  private minutes(m: Minutes, lines: readonly Line[], tickets: readonly (Ticket | null)[]): Node[] {
    const out: Node[] = [el('p', 'gist', m.summary), ...this.noted(m.points ?? [], lines)];
    const left = m.tasks.some((_, i) => !tickets[i]?.key);
    const jira = el('button', 'jira', left ? 'Create Jira tickets' : 'Jira tickets');
    jira.onclick = this.ways.tickets;
    out.push(el('div', 'tasks', '', el('h2', '', 'Tasks'), ...(m.tasks.length ? [jira] : [])));
    if (!m.tasks.length) out.push(el('p', 'none', 'No tasks came up in this meeting.'));
    for (const p of byPerson(m.tasks)) {
      const f = p.owner ? this.ways.face(p.owner) : { text: '–', me: false, hue: -1 };
      const face = el('span', 'face', f.text);
      face.ariaHidden = 'true';
      const list = el('ul', '', '', ...p.tasks.map((t) => el('li', '', '', el('p', 'what', t.text, ...(t.due ? [el('span', 'due', t.due)] : []), ...this.chip(m.tasks.indexOf(t), tickets)), this.source(t.line, lines))));
      const person = el('section', `person${f.me ? ' me' : ''}`, '', face, el('h3', 'who', ownerLabel(p.owner)), list);
      person.dataset.hue = String(f.hue);
      out.push(person);
    }
    if (m.decisions.length) out.push(el('h2', '', 'Decisions'), el('ul', 'decisions', '', ...m.decisions.map((d) => el('li', '', '', el('p', 'what', d.text), this.source(d.line, lines)))));
    out.push(el('p', 'fine', 'Written by a language model, which can be wrong. Press a quote to see where it was said.'));
    return out;
  }

  private offer(): HTMLElement {
    const b = el('button', 'link', 'Draft a follow-up email after each call');
    b.onclick = () => {
      this.ways.wantEmail();
      this.box.scrollTo({ top: 0, behavior: 'smooth' });
    };
    return el('p', 'offer', 'Want to share this? ', b);
  }

  /** your notes: your own words as they were beside the call, and below them what was said about it */
  private noted(points: readonly Point[], lines: readonly Line[]): HTMLElement[] {
    if (!points.length) return [];
    const one = (p: Point) => el('li', p.text ? 'told' : '', '', el('p', 'chip', '', el('span', 'at', clock(p.ms)), el('span', '', p.note)), ...(p.text ? [el('p', 'about', p.text)] : []), this.source(p.line, lines));
    return [el('h2', '', 'Your notes'), el('ul', 'noted', '', ...points.map(one))];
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

  private note(title: string, more = ''): HTMLElement {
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
