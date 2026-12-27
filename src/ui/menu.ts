// A button that opens a short list of things to do. The browser closes it on Escape and on a press elsewhere.

import { el } from './el';
import { icon } from './icons';

export interface Item {
  label: string;
  icon?: Parameters<typeof icon>[0];
  /** for tests and films */
  id?: string;
  /** it takes something away */
  danger?: boolean;
  /** one of several to choose from, and whether it is the one */
  on?: boolean;
  act(): void;
}
let made = 0;

/** items: asked for each time it opens, so the list fits what is on the screen */
export function menu(button: HTMLButtonElement, items: () => Item[]): void {
  const list = el('div', 'menu', '');
  list.popover = 'auto';
  list.role = 'menu';
  const anchor = `--menu-${++made}`;
  button.style.setProperty('anchor-name', anchor);
  list.style.setProperty('position-anchor', anchor);
  button.popoverTargetElement = list;
  button.ariaHasPopup = 'menu';
  button.after(list);
  list.addEventListener('beforetoggle', (e) => {
    if ((e as ToggleEvent).newState !== 'open') return;
    list.replaceChildren(
      ...items().map((x) => {
        const b = el('button', x.danger ? 'danger' : '', '', ...(x.icon ? [icon(x.icon)] : []), el('span', '', x.label), ...(x.on ? [icon('tick')] : [])) as HTMLButtonElement;
        b.type = 'button';
        if (x.id) b.id = x.id;
        b.role = x.on === undefined ? 'menuitem' : 'menuitemradio';
        if (x.on !== undefined) b.ariaChecked = String(x.on);
        b.onclick = () => {
          list.hidePopover();
          x.act();
        };
        return b;
      }),
    );
  });
  list.addEventListener('toggle', (e) => {
    if ((e as ToggleEvent).newState === 'open') (list.querySelector<HTMLElement>('[aria-checked="true"]') ?? (list.firstElementChild as HTMLElement | null))?.focus({ focusVisible: false } as FocusOptions);
  });
  list.onkeydown = (e) => {
    const all = [...list.children] as HTMLElement[];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: (at + 1) % all.length, ArrowUp: (at - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[to]?.focus();
  };
}
