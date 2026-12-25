// "Who said this?": another name for lines of a finished meeting, only here or everywhere the old name stands.

import { speakerLabel } from '../transcript';
import type { Line } from '../types';
import { el } from './el';

const some = (n: number) => (n === 1 ? 'this line' : `these ${n} lines`);
/** a label for somebody whose name nobody knew, so the same person has it everywhere */
const UNNAMED = /^Speaker \d+$/;

export class Correct {
  private readonly name: HTMLInputElement;
  private readonly form: HTMLFormElement;
  private readonly cancel = el('button', 'close', 'Cancel') as HTMLButtonElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly o: { people(): Promise<string[]>; save(lines: number[], name: string): void },
  ) {
    this.form = box.querySelector('form')!;
    this.name = box.querySelector('input')!;
    // in braces: a handler that returns false would also stop the buttons in the form
    box.onclick = (e) => {
      if (e.target === box) box.close();
    };
    this.cancel.type = 'button';
    this.cancel.onclick = () => box.close();
  }

  async open(lines: readonly Line[], here: number[]): Promise<void> {
    const from = speakerLabel(lines[here[0]]);
    const every = lines.flatMap((l, i) => (speakerLabel(l) === from ? [i] : []));
    this.box.querySelector('.quote')!.textContent = `“${here.map((i) => lines[i].text).join(' ')}”`;
    this.name.value = '';
    const save = (label: string, which: number[], main: boolean) => {
      const b = el('button', main ? 'do' : '', label) as HTMLButtonElement;
      b.value = which === every ? 'every' : 'here';
      return b;
    };
    const only = save(every.length === here.length ? 'Save' : `Change ${some(here.length)}`, here, true);
    const all = save(`Change all ${every.length} of ${from}`, every, true);
    // Enter presses the first one
    const buttons = every.length === here.length ? [only] : UNNAMED.test(from) ? [all, only] : [only, all];
    buttons.slice(1).forEach((b) => (b.className = ''));
    this.box.querySelector('.ways')!.replaceChildren(...buttons, this.cancel);
    this.form.onsubmit = (e) => {
      if (!this.name.value.trim()) {
        e.preventDefault();
        return this.name.focus();
      }
      this.o.save((e.submitter as HTMLButtonElement | null)?.value === 'every' ? every : here, this.name.value);
    };
    const chips = this.box.querySelector('.people')!;
    chips.replaceChildren();
    this.box.showModal();
    this.name.focus();
    const people = (await this.o.people()).filter((p) => p !== from);
    chips.replaceChildren(
      ...people.map((p) => {
        const b = el('button', '', p) as HTMLButtonElement;
        b.type = 'button';
        b.onclick = () => {
          this.name.value = p;
          this.name.focus();
        };
        return b;
      }),
    );
  }

  close(): void {
    if (this.box.open) this.box.close();
  }
}
