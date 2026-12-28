// What the search in the meetings found, and the answer to a question, which opens above the bar where it was asked.

import { isAgent } from '../agents/agents';
import type { Tier } from '../minutes/model';
import type { Source } from '../ask/ask';
import type { Found as Meeting, Hit, Results } from '../find/find';
import type { About, Answer as Asked } from '../main/find';
import type { SummaryState } from '../main/minutes';
import { clock } from '../transcript';
import { el } from './el';
import { iconButton } from './icons';
import { progress } from './models';
import { day, names, time } from './when';

const NOTED = { line: '', note: 'Your note', task: 'Task', decision: 'Decision', summary: 'Summary' };
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const button = (cls: string, label: string, act: () => void): HTMLElement => {
  const b = el('button', cls, label) as HTMLButtonElement;
  b.type = 'button';
  b.onclick = act;
  return b;
};

/** the meetings with the words, and the lines that have them */
export class Found {
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: { open(dir: string, at: number | 'summary' | null): void; ask(question: string): void },
  ) {}

  show(r: Results | null, query: string): void {
    this.box.hidden = !query;
    if (query && !r) return;
    const key = JSON.stringify([new Date().toDateString(), r, r?.meetings.length ? '' : query]);
    if (key === this.key) return;
    this.key = key;
    this.box.replaceChildren(...(r ? this.results(r, query) : []));
  }

  private results(r: Results, query: string): Node[] {
    if (!r.meetings.length) return [el('div', 'blank', '', el('h2', '', 'No meeting has these words'), el('p', '', 'Try fewer words, or ask instead.'), button('do', `Ask “${query}”`, () => this.ways.ask(query)))];
    return [...r.meetings.map((m) => this.meeting(m)), ...(r.more ? [el('p', 'rest', `And ${r.more} more. Another word narrows it down.`)] : [])];
  }

  private meeting(m: Meeting): HTMLElement {
    const when = `${day(m.startedAt)}, ${time(m.startedAt)}`;
    const head = el('button', 'which', '', el('span', 'title', m.title ?? when), el('span', 'facts', [m.title ? when : '', names(m.people)].filter(Boolean).join(' · ')));
    head.onclick = () => this.ways.open(m.dir, null);
    return el('section', '', '', head, ...m.hits.map((h) => this.hit(m.dir, h)), ...(m.more ? [el('p', 'rest', `${plural(m.more, 'more place')} in this meeting`)] : []));
  }

  private hit(dir: string, h: Hit): HTMLElement {
    const text = el('span', 'text', '');
    let at = 0;
    for (const [from, to] of h.marks) {
      text.append(h.text.slice(at, from), el('mark', '', h.text.slice(from, to)));
      at = to;
    }
    text.append(h.text.slice(at));
    const b = el('button', 'hit', '', el('span', 'at', h.kind === 'line' ? clock(h.ms!) : NOTED[h.kind]), el('span', '', '', ...(h.who ? [el('span', 'by', h.who)] : []), text));
    b.onclick = () => this.ways.open(dir, h.line ?? 'summary');
    return b;
  }
}

const READING: Record<About, string> = { call: 'Reading this call', meeting: 'Reading this meeting', all: 'Reading what your meetings say about this' };
const SILENT: Record<About, string> = { call: 'This call doesn’t seem to say.', meeting: 'This meeting doesn’t seem to say.', all: 'Your meetings don’t seem to say.' };

export class Answer {
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: {
      open(dir: string, at: number | 'summary' | null): void;
      ask(question: string, about: About): void;
      /** open the choice of summary models */
      choose(): void;
      /** get this model, only for questions */
      fetch(tier: Tier): void;
      /** the answer was read */
      close(): void;
    },
  ) {
    // said once it is complete, not word by word
    box.ariaLive = 'polite';
  }

  show(a: Asked | null, summary: SummaryState): void {
    const key = JSON.stringify([a, a?.step === 'model' && [summary.download, summary.error]]);
    if (key === this.key) return;
    this.key = key;
    this.box.hidden = !a;
    this.box.ariaBusy = String(a?.step === 'looking' || a?.step === 'writing');
    const had = this.box.contains(document.activeElement);
    this.box.replaceChildren(...(a ? [el('div', 'asked', '', el('h2', '', a.question), iconButton('cross', 'Close the answer', this.ways.close)), ...this.card(a, summary)] : []));
    if (had && a) this.box.querySelector<HTMLElement>('.icon')!.focus();
  }

  private card(a: Asked, summary: SummaryState): Node[] {
    const again = () => this.ways.ask(a.question, a.about);
    if (a.step === 'model') {
      // an agent writes the summaries, and goes on doing that
      const best = isAgent(summary.using) ? summary.models.find((m) => m.recommended)! : null;
      const about = el('p', 'soft', best ? 'A model on this computer answers questions about your meetings. It is downloaded once.' : 'The summary model can answer this from your meetings, on this computer. It is downloaded once.');
      if (summary.download) return [about, this.progress(progress(summary)!, summary.download.part)];
      return [about, ...(summary.error ? [el('p', 'wrong', summary.error)] : []), best ? button('do', `Download ${(best.bytes / 1e9).toFixed(1)} GB`, () => this.ways.fetch(best.tier)) : button('do', 'Choose a summary model', this.ways.choose)];
    }
    if (a.step === 'later') return [el('p', '', 'You get the answer right after the call.'), el('p', 'soft', 'This computer needs all of its power for the live text now.')];
    if (a.step === 'looking') return [this.progress(READING[a.about])];
    if (a.step === 'none') return [el('p', '', SILENT[a.about]), a.about === 'all' ? el('p', 'soft', 'Other words may help, or a shorter question.') : button('link', 'Look in all meetings', () => this.ways.ask(a.question, 'all'))];
    if (a.step === 'failed') return [el('p', '', 'The question could not be answered.'), el('p', 'soft', a.why), button('do', 'Try again', again)];
    // the words are written as they come, and each sentence gets its sources at its end
    const said = a.said.map((s) => el('div', 'said', '', el('p', '', s.text), ...s.from.map((f) => this.source(f, a.about))));
    return [...said, ...(a.step === 'done' ? [el('p', 'soft fine', 'Written by a language model, which can be wrong. Press a quote to see where it was said.')] : [])];
  }

  private source(s: Source, about: About): HTMLElement {
    // in one meeting, which one it is needs no saying
    const where = [s.kind === 'line' ? '' : NOTED[s.kind], s.who, ...(about === 'all' ? [s.title, `${day(s.startedAt)}${s.ms === null ? '' : ` at ${clock(s.ms)}`}`] : [s.ms === null ? '' : clock(s.ms)])].filter(Boolean).join(', ');
    const b = el('button', 'source', `“${s.text}”`, el('span', '', where));
    b.onclick = () => this.ways.open(s.dir, s.line ?? 'summary');
    return b;
  }

  private progress(label: string, part?: number): HTMLElement {
    const bar = el('progress', '', '') as HTMLProgressElement;
    if (part !== undefined) bar.value = part;
    bar.ariaLabel = label;
    return el('div', 'progress', '', el('p', '', label), bar);
  }
}
