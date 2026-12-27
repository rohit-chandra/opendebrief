// "Your words": names, products and jargon that must be spelled right, as a cloud that grows with each one.

import { cleanWords, MOST_WORDS, splitWords } from '../words';
import { el } from './el';

/** what an empty list shows: how a word sounds to a model that never saw it, and what it becomes */
const EXAMPLES = [
  ['cooper netties', 'Kubernetes'],
  ['shiv on', 'Siobhán'],
  ['okay ours', 'OKRs'],
  ['post gress', 'Postgres'],
];
const EXAMPLE_MS = 3200;
const MOST_NAMES = 8;
/** the same word always has the same colour */
const hue = (word: string) => String([...word].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % 4);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export class Words {
  private words: string[] = [];
  private names: string[] = [];
  private key = '';
  /** lists on their way to the main process. Until it has them, what it says is older than what is here */
  private saving = 0;
  private turn?: number;
  private before: string[] | null = null;
  private readonly field: HTMLInputElement;
  private readonly add: HTMLButtonElement;
  private readonly cloud: HTMLElement;
  private readonly met: HTMLElement;
  private readonly said: HTMLElement;
  private readonly undo: HTMLButtonElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly o: { save(words: string[]): Promise<void>; names(): Promise<string[]> },
  ) {
    const find = <T extends HTMLElement>(what: string) => box.querySelector<T>(what)!;
    this.field = find('input');
    this.add = find('form button');
    this.cloud = find('.cloud');
    this.met = find('.met');
    this.said = find('.told span');
    this.undo = find('.told button');
    box.onclose = () => {
      // what was typed and not added yet is meant to be in the list too
      this.take(this.field.value);
      clearInterval(this.turn);
    };
    find<HTMLFormElement>('form').onsubmit = (e) => {
      e.preventDefault();
      this.take(this.field.value);
      this.field.focus();
    };
    this.field.oninput = () => (this.add.disabled = !this.field.value.trim());
    // a field of one line would glue the lines of a pasted list together
    this.field.onpaste = (e) => {
      const text = e.clipboardData?.getData('text') ?? '';
      if (splitWords(text.trim()).length < 2) return;
      e.preventDefault();
      this.take(text);
    };
    this.undo.onclick = () => {
      if (!this.before) return;
      this.change(this.before, '');
      this.field.focus();
    };
  }

  async open(): Promise<void> {
    this.tell('');
    this.field.value = '';
    this.add.disabled = true;
    this.key = '';
    this.draw();
    this.box.showModal();
    this.field.focus();
    this.names = await this.o.names();
    this.draw();
  }

  show(words: string[]): void {
    if (this.saving) return;
    this.words = words;
    if (this.box.open) this.draw();
  }

  private take(text: string): void {
    const more = cleanWords(splitWords(text));
    this.field.value = '';
    this.add.disabled = true;
    if (!more.length) return;
    // the one that is there already gets the new spelling, at the end, where it can be seen to arrive
    const kept = this.words.filter((w) => !more.some((m) => same(m, w)));
    const all = [...kept, ...more].slice(0, MOST_WORDS);
    const left = kept.length + more.length - all.length;
    this.change(all, left ? `The list is full: ${MOST_WORDS} words. ${left} did not fit.` : more.length > 1 ? `Added ${more.length} words.` : '');
    this.cloud.scrollTop = this.cloud.scrollHeight;
  }

  private remove(word: string): void {
    const at = this.words.indexOf(word);
    const before = this.words;
    this.change(before.filter((w) => w !== word), `Removed ${word}.`, before);
    // the keyboard stays where it was
    const crosses = this.cloud.querySelectorAll<HTMLElement>('button');
    (crosses[Math.min(at, crosses.length - 1)] ?? this.field).focus();
  }

  private change(words: string[], say: string, before: string[] | null = null): void {
    this.words = words;
    this.tell(say, before);
    this.draw();
    this.saving++;
    void this.o.save(words).finally(() => this.saving--);
  }

  private tell(say: string, before: string[] | null = null): void {
    this.before = before;
    this.said.textContent = say;
    this.undo.hidden = !before;
  }

  private draw(): void {
    const names = this.names.filter((n) => !this.words.some((w) => same(w, n))).slice(0, MOST_NAMES);
    const key = JSON.stringify([this.words, names]);
    if (key === this.key) return;
    this.key = key;
    this.met.hidden = !names.length;
    this.met.querySelector('div')!.replaceChildren(
      ...names.map((n) => {
        const b = el('button', '', n) as HTMLButtonElement;
        b.type = 'button';
        b.ariaLabel = `Add ${n}`;
        b.onclick = () => {
          this.take(n);
          this.field.focus();
        };
        return b;
      }),
    );
    this.cloud.classList.toggle('none', !this.words.length);
    if (!this.words.length) return this.example();
    clearInterval(this.turn);
    this.turn = undefined;
    // those that stay are kept, so that only a new one floats in
    const here = new Map([...this.cloud.querySelectorAll<HTMLElement>('li')].map((li) => [li.dataset.word, li]));
    const list = this.cloud.querySelector('ul') ?? el('ul', '', '');
    list.ariaLabel = 'Your words';
    list.replaceChildren(...this.words.map((w) => here.get(w) ?? this.chip(w)));
    if (!list.parentNode) this.cloud.replaceChildren(list);
  }

  private chip(word: string): HTMLElement {
    const cross = el('button', '', '') as HTMLButtonElement;
    cross.ariaLabel = `Remove ${word}`;
    cross.onclick = () => this.remove(word);
    const li = el('li', '', word, cross);
    li.dataset.word = word;
    li.dataset.hue = hue(word);
    return li;
  }

  /** one example after the other, until there is a first word */
  private example(): void {
    let n = 0;
    const next = () => {
      const [heard, meant] = EXAMPLES[n++ % EXAMPLES.length];
      const pair = el('p', 'pair', '', el('s', '', heard), el('b', '', meant));
      pair.dataset.hue = String(n % 4);
      pair.ariaHidden = 'true';
      this.cloud.replaceChildren(pair);
    };
    next();
    clearInterval(this.turn);
    this.turn = window.setInterval(next, EXAMPLE_MS);
  }
}
