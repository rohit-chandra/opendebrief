// The sidebar folds to a strip of icons and back. It folds by itself while a call is recorded, and in a narrow window it
// opens over the page.

const NARROW = matchMedia('(max-width: 799px)');
const KEPT = 'folded';

export class Sidebar {
  private folded = false;
  private live = false;

  constructor(
    private readonly box: HTMLElement,
    private readonly button: HTMLButtonElement,
  ) {
    button.onclick = () => this.fold(!this.folded);
    NARROW.onchange = () => this.settle();
    document.addEventListener('pointerdown', (e) => {
      if (NARROW.matches && !this.folded && !box.contains(e.target as Node)) this.set(true);
    });
    // in the strip of icons, the glass opens the sidebar with its field
    box.addEventListener('focusin', (e) => e.target instanceof HTMLInputElement && this.folded && this.set(false));
    this.settle();
  }

  /** live: a call is on the screen, and gets the room */
  during(live: boolean): void {
    if (live === this.live) return;
    this.live = live;
    this.settle();
  }

  fold(to: boolean): void {
    // how it is during a call, or in a narrow window, says nothing about the rest of the time
    if (!this.live && !NARROW.matches) localStorage.setItem(KEPT, String(to));
    this.set(to);
  }

  /** a page was chosen: in a narrow window the sidebar stood over it */
  chosen(): void {
    if (NARROW.matches) this.set(true);
  }


  private settle(): void {
    this.set(this.live || NARROW.matches || localStorage.getItem(KEPT) === 'true');
  }
  private set(folded: boolean): void {
    this.folded = folded;
    document.body.classList.toggle('folded', folded);
    this.button.title = this.button.ariaLabel = folded ? 'Open the sidebar' : 'Fold the sidebar';
    this.button.ariaExpanded = String(!folded);
    // what can't be seen can't be reached with the keyboard either
    this.box.querySelector<HTMLElement>('#near')!.inert = folded;
  }
}
