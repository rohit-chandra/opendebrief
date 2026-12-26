// "Export meeting": what goes into the file, with the page itself beside it, and the two kinds of file.

import { page } from '../export/page';
import { paper, type Format, type Parts, type Source } from '../export/paper';
import type { Exported } from '../main/export';
import { speakerLabel } from '../transcript';
import { el } from './el';

/** more than fits on the first page */
const PREVIEW_TURNS = 24;

export class Export {
  private meeting: (Source & { dir: string }) | null = null;
  /** the meeting that the switches were set for */
  private dir = '';
  private drawn = '';
  private busy = false;
  private readonly sheets: HTMLElement;
  private readonly paper: HTMLElement;
  private readonly summary: HTMLInputElement;
  private readonly transcript: HTMLInputElement;
  private readonly me: HTMLInputElement;
  private readonly formats: HTMLButtonElement[];
  private readonly problem: HTMLElement;
  private readonly saved: HTMLElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly o: { save(dir: string, format: Format, parts: Parts): Promise<Exported>; open(what: 'file' | 'folder'): void; name(name: string): void },
  ) {
    const find = <T extends HTMLElement>(q: string) => box.querySelector<T>(q)!;
    this.sheets = find('.sheets');
    this.paper = find('.paper');
    this.summary = find('[name="summary"]');
    this.transcript = find('[name="transcript"]');
    this.me = find('[name="me"]');
    this.problem = find('.problem');
    this.saved = find('.saved');
    this.formats = [...box.querySelectorAll<HTMLButtonElement>('[data-format]')];
    for (const b of this.formats) b.onclick = () => void this.save(b);
    this.summary.onchange = this.transcript.onchange = () => {
      this.said(null);
      this.draw();
    };
    this.me.oninput = () => this.draw();
    this.me.onchange = () => o.name(this.me.value);
    find('.close').onclick = () => box.close();
    box.onclick = (e) => {
      if (e.target === box) box.close();
    };
  }

  /** null: there is nothing to export in the window */
  show(meeting: (Source & { dir: string }) | null): void {
    const had = !!this.meeting?.minutes;
    this.meeting = meeting;
    if (!this.box.open) return;
    if (!meeting || meeting.dir !== this.dir) return this.box.close();
    // the summary was written while this was open
    if (meeting.minutes && !had) this.summary.checked = true;
    this.draw();
  }

  open(): void {
    const m = this.meeting;
    if (!m) return;
    if (m.dir !== this.dir) {
      this.dir = m.dir;
      this.transcript.checked = !m.minutes;
      this.summary.checked = !!m.minutes;
    }
    this.me.value = m.me;
    // asked for only while the app doesn't know it, and somebody would wonder who "You" is
    this.box.querySelector<HTMLElement>('.mine')!.hidden = !!m.me || !(m.lines.some((l) => speakerLabel(l) === 'You') || m.minutes?.tasks.some((t) => t.owner === 'You'));
    this.said(null);
    this.draw();
    this.box.showModal();
    this.formats[0].focus();
  }

  private get parts(): Parts {
    return { summary: this.summary.checked && !!this.meeting?.minutes, transcript: this.transcript.checked };
  }

  private draw(): void {
    const m = this.meeting!;
    this.summary.disabled = !m.minutes;
    if (!m.minutes) this.summary.checked = false;
    this.box.querySelector<HTMLElement>('.unwritten')!.hidden = !!m.minutes;
    const parts = this.parts;
    const none = !parts.summary && !parts.transcript;
    for (const b of this.formats) b.disabled = this.busy || none;
    this.sheets.classList.toggle('many', parts.transcript);
    this.sheets.classList.toggle('empty', none);
    const html = page(paper({ ...m, me: this.me.value }, parts), PREVIEW_TURNS);
    if (html === this.drawn) return;
    this.drawn = html;
    this.paper.innerHTML = html;
  }

  private async save(b: HTMLButtonElement): Promise<void> {
    if (this.busy || !this.meeting) return;
    this.busy = true;
    this.said(null);
    this.draw();
    b.classList.add('busy');
    // a name that was just typed is saved first
    if (this.me.value !== this.meeting.me) this.o.name(this.me.value);
    const done = await this.o.save(this.dir, b.dataset.format as Format, this.parts).catch((e: Error): Exported => ({ why: e.message }));
    this.busy = false;
    b.classList.remove('busy');
    if (!this.meeting) return;
    this.draw();
    this.said(done);
    if (done && 'file' in done) this.saved.querySelector('button')!.focus();
    else b.focus();
  }

  private said(done: Exported): void {
    this.problem.hidden = !(done && 'why' in done);
    this.problem.textContent = done && 'why' in done ? done.why : '';
    this.sheets.classList.toggle('done', !!done && 'file' in done);
    if (!done || !('file' in done)) return this.saved.replaceChildren();
    const act = (label: string, what: 'file' | 'folder') => {
      const b = el('button', 'link', label);
      b.onclick = () => this.o.open(what);
      return b;
    };
    this.saved.replaceChildren(el('p', '', 'Saved ', el('bdi', '', done.file)), act('Open', 'file'), act('Show in folder', 'folder'));
  }
}
