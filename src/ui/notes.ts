// Your own notes beside the live transcript: one field, and a chip for each note. A chip that is pressed goes back into the field.

import type { Note } from '../notes';
import { clock } from '../transcript';
import { el } from './el';

/** what is typed is saved this soon, without waiting for Enter */
const SOON_MS = 250;

export class Notes {
  private readonly chips: HTMLElement;
  private readonly field: HTMLInputElement;
  private readonly keep: HTMLButtonElement;
  private readonly shown = new Map<number, HTMLElement>();
  private meeting: { startedAt: number; notes: Note[] } | null = null;
  /** the note in the field: its meeting and its time */
  private open: { meeting: number; ms: number } | null = null;
  private timer?: number;

  constructor(
    private readonly box: HTMLElement,
    private readonly save: (meeting: number, ms: number, text: string) => void,
    /** bring the field on the screen */
    private readonly reveal: () => void,
  ) {
    this.chips = box.querySelector('.chips')!;
    this.field = box.querySelector('input')!;
    this.keep = box.querySelector('form button')!;
    this.field.oninput = () => {
      if (!this.meeting) return;
      // the time is that of the first letter: what it is about was said just before
      this.open ??= { meeting: this.meeting.startedAt, ms: Math.max(0, Date.now() - this.meeting.startedAt) };
      this.keep.hidden = false;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.write(), SOON_MS);
    };
    box.querySelector('form')!.onsubmit = (e) => {
      e.preventDefault();
      this.close();
      this.field.focus();
    };
    this.field.onkeydown = (e) => {
      if (e.key === 'Escape') this.close();
    };
    // someone who starts to type in this window during a call wants to note something
    document.addEventListener('keydown', (e) => {
      const at = document.activeElement;
      if (e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey || !this.ready() || at instanceof HTMLInputElement || at instanceof HTMLSelectElement) return;
      this.reveal();
      this.field.focus();
    });
  }

  /** m: the meeting that can get notes now, or null. open: they are on the screen */
  show(m: { startedAt: number; notes: Note[] } | null, open: boolean): void {
    if (this.open && this.open.meeting !== m?.startedAt) this.close();
    if (this.meeting?.startedAt !== m?.startedAt) {
      this.shown.clear();
      this.chips.replaceChildren();
    }
    this.meeting = m;
    this.box.hidden = !m || !open;
    if (m) this.draw();
  }

  private ready(): boolean {
    return !!this.meeting && !document.querySelector('dialog[open]');
  }

  private draw(): void {
    // the one in the field is not shown twice
    const notes = this.meeting!.notes.filter((n) => n.ms !== this.open?.ms);
    for (const [ms, chip] of this.shown) if (!notes.some((n) => n.ms === ms)) {
      chip.remove();
      this.shown.delete(ms);
    }
    let added = false;
    notes.forEach((n, i) => {
      let chip = this.shown.get(n.ms);
      if (!chip) {
        this.shown.set(n.ms, (chip = this.chip(n.ms)));
        this.chips.insertBefore(chip, this.chips.children[i] ?? null);
        added = true;
      }
      const text = chip.querySelector('.text')!;
      if (text.textContent !== n.text) text.textContent = n.text;
      chip.querySelector('.drop')!.ariaLabel = `Delete the note ${n.text}`;
    });
    this.chips.hidden = !notes.length;
    if (added) this.chips.scrollTop = this.chips.scrollHeight;
  }

  private chip(ms: number): HTMLElement {
    const edit = el('button', 'edit', '', el('span', 'at', clock(ms)), el('span', 'text', '')) as HTMLButtonElement;
    edit.title = 'Change this note';
    edit.onclick = () => {
      this.close();
      const n = this.meeting?.notes.find((x) => x.ms === ms);
      if (!n) return;
      this.open = { meeting: this.meeting!.startedAt, ms };
      this.field.value = n.text;
      this.keep.hidden = false;
      this.field.focus();
      this.draw();
    };
    const drop = el('button', 'drop', '');
    drop.title = 'Delete this note';
    drop.innerHTML = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16"><path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/></svg>';
    drop.onclick = () => {
      this.save(this.meeting!.startedAt, ms, '');
      this.field.focus();
    };
    const chip = el('span', 'chip', '', edit, drop);
    chip.role = 'listitem';
    return chip;
  }

  private write(): void {
    clearTimeout(this.timer);
    if (this.open) this.save(this.open.meeting, this.open.ms, this.field.value);
  }

  /** the note is finished, and the field is free for the next one */
  private close(): void {
    this.write();
    this.open = null;
    this.field.value = '';
    this.keep.hidden = true;
  }
}
