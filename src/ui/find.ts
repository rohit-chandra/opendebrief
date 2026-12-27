// The search in the past meetings: the answer to a question, and below it the meetings and lines with its words.

import type { Source } from '../ask/ask';
import type { Found, Hit } from '../find/find';
import type { Answer, FindState } from '../main/find';
import type { SummaryState } from '../main/minutes';
import { clock } from '../transcript';
import { el } from './el';
import { progress } from './models';
import { day, names, time } from './when';

interface Ways {
  /** open this meeting, at a line of its transcript or with its summary */
  open(dir: string, at: number | 'summary' | null): void;
  ask(question: string): void;
  /** open the choice of summary models */
  choose(): void;
}
const NOTED = { line: '', note: 'Your note', task: 'Task', decision: 'Decision', summary: 'Summary' };
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export class Find {
  private answered = '';
  private listed = '';
  private readonly answer = el('section', 'answer', '');
  private readonly list = el('div', 'results', '');

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Ways,
  ) {
    // said once it is complete, not word by word
    this.answer.ariaLive = 'polite';
    box.append(this.answer, this.list);
  }

  show(s: FindState, summary: SummaryState): void {
    const a = s.answer;
    const answered = JSON.stringify([a, a?.step === 'model' && [summary.download, summary.error]]);
    if (answered !== this.answered) {
      const other = JSON.parse(this.answered || '[null]')[0]?.question !== a?.question;
      this.answered = answered;
      this.answer.hidden = !a;
      this.answer.ariaBusy = String(a?.step === 'looking' || a?.step === 'writing');
      this.answer.replaceChildren(...(a ? this.card(a, summary) : []));
      if (a && other) this.box.scrollTop = 0;
    }
    const listed = JSON.stringify([new Date().toDateString(), s.results]);
    if (listed === this.listed) return;
    this.listed = listed;
    this.list.replaceChildren(...(s.results ? this.results(s.results) : []));
  }

  private card(a: Answer, summary: SummaryState): Node[] {
    const head = el('h2', '', a.question);
    if (a.step === 'model') {
      const about = el('p', 'soft', 'The summary model can answer this from your meetings, on this computer. It is downloaded once.');
      if (summary.download) return [head, about, this.progress(progress(summary)!, summary.download.part)];
      return [head, about, ...(summary.error ? [el('p', 'wrong', summary.error)] : []), this.button('Choose a summary model', this.ways.choose)];
    }
    if (a.step === 'looking') return [head, this.progress('Reading what your meetings say about this')];
    if (a.step === 'none') return [head, el('p', '', 'Your meetings don’t seem to say.'), el('p', 'soft', 'Other words may help, or a shorter question.')];
    if (a.step === 'failed') return [head, el('p', '', 'The question could not be answered.'), el('p', 'soft', a.why), this.button('Try again', () => this.ways.ask(a.question))];
    // the words are written as they come, and each sentence gets its sources at its end
    const said = a.said.map((s) => el('div', 'said', '', el('p', '', s.text), ...s.from.map((f) => this.source(f))));
    return [head, ...said, ...(a.step === 'done' ? [el('p', 'soft fine', 'Written by a language model, which can be wrong. Press a quote to see where it was said.')] : [])];
  }

  private source(s: Source): HTMLElement {
    const where = [s.kind === 'line' ? '' : NOTED[s.kind], s.who, s.title, `${day(s.startedAt)}${s.ms === null ? '' : ` at ${clock(s.ms)}`}`].filter(Boolean).join(', ');
    const b = el('button', 'source', `“${s.text}”`, el('span', '', where));
    b.onclick = () => this.ways.open(s.dir, s.line ?? 'summary');
    return b;
  }

  private results(r: NonNullable<FindState['results']>): Node[] {
    const n = r.meetings.length + r.more;
    if (!n) return [el('p', 'count', 'No meeting has these words.')];
    return [
      el('p', 'count', r.partly ? `No meeting has all of these words. ${plural(n, 'meeting')} with some of them:` : plural(n, 'meeting')),
      ...r.meetings.map((m) => this.meeting(m)),
      ...(r.more ? [el('p', 'count', `And ${r.more} more. Another word narrows it down.`)] : []),
    ];
  }

  private meeting(m: Found): HTMLElement {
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

  private button(label: string, act: () => void): HTMLElement {
    const b = el('button', 'do', label);
    b.onclick = act;
    return b;
  }

  private progress(label: string, part?: number): HTMLElement {
    const bar = el('progress', '', '') as HTMLProgressElement;
    if (part !== undefined) bar.value = part;
    bar.ariaLabel = label;
    return el('div', 'progress', '', el('p', '', label), bar);
  }
}
