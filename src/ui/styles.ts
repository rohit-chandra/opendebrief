// The choice of a summary style: a button above the summary that names the style in use, and a small page for each to pick from.

import { LAYOUTS, STYLES, type Style } from '../minutes/styles';
import { el } from './el';
import { icon } from './icons';
import { page } from './look';

export class Styles {
  private now: Style | null = null;
  private readonly all: HTMLButtonElement[];

  constructor(
    private readonly button: HTMLButtonElement,
    private readonly box: HTMLElement,
    pick: (style: Style) => void,
  ) {
    this.all = STYLES.map((s) => {
      const b = el('button', 'look', '', page(s), el('span', '', '', el('span', 'name', LAYOUTS[s].name), el('span', 'about', LAYOUTS[s].about))) as HTMLButtonElement;
      b.onclick = () => {
        box.hidePopover();
        if (s !== this.now) pick(s);
      };
      return b;
    });
    box.querySelector('.looks')!.replaceChildren(...this.all);
    box.addEventListener('toggle', (e) => {
      const open = (e as ToggleEvent).newState === 'open';
      button.ariaExpanded = String(open);
      if (open) this.all[STYLES.indexOf(this.now!)]?.focus();
    });
    box.onkeydown = (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      const at = this.all.indexOf(document.activeElement as HTMLButtonElement);
      if (!step || at < 0) return;
      e.preventDefault();
      this.all[(at + step + this.all.length) % this.all.length].focus();
    };
  }

  /** null: there is nothing to choose for */
  show(style: Style | null): void {
    this.button.hidden = !style;
    if (!style && this.box.matches(':popover-open')) this.box.hidePopover();
    if (!style || style === this.now) return;
    this.now = style;
    this.button.replaceChildren(icon('page'), el('span', '', LAYOUTS[style].name));
    this.button.ariaLabel = `Summary style: ${LAYOUTS[style].name}`;
    this.all.forEach((b, i) => (b.ariaPressed = String(STYLES[i] === style)));
  }
}
