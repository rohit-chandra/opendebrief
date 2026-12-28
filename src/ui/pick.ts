// A field that searches as you type, for lists too long to show, such as a company's projects and people.

import { el } from './el';

export interface Item {
  id: string;
  name: string;
  /** shown smaller, after the name */
  more?: string;
}

const PAUSE_MS = 250;
let count = 0;

export class Pick {
  readonly box: HTMLElement;
  /** what is typed counts as it is, because nobody here has the list */
  free = false;
  readonly input = el('input', '', '') as HTMLInputElement;
  private readonly list = el('ul', 'options', '');
  private items: Item[] = [];
  private at = -1;
  private chosen: Item | null = null;
  private asked = 0;
  private timer = 0;
  private moved?: AbortController;
  /** the options shown are not yet those for the words typed. enter: pressed meanwhile, so the first one is taken when they come */
  private late: 'typed' | 'enter' | null = null;

  /** empty: what an empty field means, or null if something must be chosen */
  constructor(
    label: string,
    private readonly empty: string | null,
    private readonly find: (search: string) => Promise<Item[]>,
    private readonly choose: (item: Item | null) => void,
  ) {
    const { input, list } = this;
    list.id = `options-${++count}`;
    list.popover = 'manual';
    list.role = 'listbox';
    list.ariaLabel = label;
    input.role = 'combobox';
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.placeholder = empty ?? 'Type to search';
    input.setAttribute('aria-controls', list.id);
    input.ariaExpanded = 'false';
    input.ariaAutoComplete = 'list';
    input.ariaLabel = label;
    this.box = el('div', 'pick', '', input, list);
    input.onfocus = () => {
      input.select();
      void this.search('');
    };
    input.onclick = () => {
      if (!this.open) void this.search('');
    };
    input.oninput = () => {
      clearTimeout(this.timer);
      this.late = 'typed';
      this.timer = window.setTimeout(() => void this.search(input.value.trim()), PAUSE_MS);
    };
    input.onblur = () => {
      // an emptied field means nobody; half a word means nothing
      const typed = input.value.trim();
      if (!typed && this.empty !== null && this.chosen) this.take(null);
      if (this.free && typed && typed !== this.chosen?.name) this.take(this.items.find((i) => i.name.toLowerCase() === typed.toLowerCase()) ?? { id: typed, name: typed });
      this.close();
      input.value = this.chosen?.name ?? '';
    };
    input.onkeydown = (e) => this.key(e);
    // the field keeps the keyboard while an option is pressed
    list.onpointerdown = (e) => e.preventDefault();
  }

  get value(): Item | null {
    return this.chosen;
  }
  set(item: Item | null): void {
    if (this.chosen?.id === item?.id && this.chosen?.name === item?.name) return;
    this.chosen = item;
    if (document.activeElement !== this.input) this.input.value = item?.name ?? '';
  }

  private get open(): boolean {
    return this.list.matches(':popover-open');
  }

  private async search(words: string): Promise<void> {
    const turn = ++this.asked;
    if (!this.open && !this.free) this.show([el('li', 'say', 'Searching')]);
    const found = await this.find(words).catch(() => []);
    if (turn !== this.asked || document.activeElement !== this.input) return;
    const taken = this.late === 'enter' ? found[0] : null;
    this.late = null;
    if (taken) {
      this.take(taken);
      return this.close();
    }
    this.items = found;
    this.at = words && found.length ? 0 : found.findIndex((i) => i.id === this.chosen?.id);
    this.show(found.length ? found.map((i, n) => this.option(i, n)) : [el('li', 'say', words ? `Nothing found for “${words}”` : this.free ? 'Type a name' : 'Type to search')]);
    this.mark();
  }

  private option(i: Item, n: number): HTMLElement {
    const li = el('li', '', i.name, ...(i.more ? [el('span', '', i.more)] : []));
    li.role = 'option';
    li.id = `${this.list.id}-${n}`;
    li.onclick = () => {
      this.take(i);
      this.close();
    };
    return li;
  }

  private show(rows: HTMLElement[]): void {
    this.list.replaceChildren(...rows);
    if (!this.open) {
      this.list.showPopover();
      // it stays with its field, also when that is scrolled into view because it was pressed
      this.moved = new AbortController();
      const follow = () => this.place();
      addEventListener('scroll', follow, { capture: true, passive: true, signal: this.moved.signal });
      addEventListener('resize', follow, { signal: this.moved.signal });
    }
    this.input.ariaExpanded = 'true';
    this.place();
  }

  private place(): void {
    const r = this.input.getBoundingClientRect();
    const below = innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 160 && above > below;
    const height = Math.min(264, up ? above : below);
    Object.assign(this.list.style, { left: `${r.left}px`, width: `${r.width}px`, maxHeight: `${height}px`, top: up ? 'auto' : `${r.bottom + 4}px`, bottom: up ? `${innerHeight - r.top + 4}px` : 'auto' });
  }

  close(): void {
    clearTimeout(this.timer);
    this.late = null;
    this.asked++;
    this.moved?.abort();
    if (this.open) this.list.hidePopover();
    this.input.ariaExpanded = 'false';
    this.input.removeAttribute('aria-activedescendant');
  }

  private take(item: Item | null): void {
    this.chosen = item;
    this.input.value = item?.name ?? '';
    this.choose(item);
  }

  private mark(): void {
    [...this.list.children].forEach((li, n) => li.role === 'option' && (li.ariaSelected = String(n === this.at)));
    const li = this.at >= 0 ? this.list.children[this.at] : null;
    li?.scrollIntoView({ block: 'nearest' });
    if (li) this.input.setAttribute('aria-activedescendant', li.id);
    else this.input.removeAttribute('aria-activedescendant');
  }

  private key(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.open) return void this.search('');
      if (this.items.length) this.at = (this.at + (e.key === 'ArrowDown' ? 1 : this.at < 0 ? 0 : -1) + this.items.length) % this.items.length;
      this.mark();
    } else if (e.key === 'Enter' && this.open) {
      e.preventDefault();
      if (this.late) return void (this.late = 'enter');
      if (this.items[this.at]) this.take(this.items[this.at]);
      this.close();
    } else if (e.key === 'Escape' && this.open) {
      // closes the list, not the window it is in
      e.preventDefault();
      e.stopPropagation();
      this.close();
      this.input.value = this.chosen?.name ?? '';
    }
  }
}
