// "Export meeting": the page itself, and a bar below it with what goes into the file and the two kinds of file.

import { page } from '../export/page';
import { paper, type Format, type Parts, type Source } from '../export/paper';
import type { Exported } from '../main/export';
import { speakerLabel } from '../transcript';
import { el } from './el';

/** a few pages to scroll through; three hours would be slow to draw */
const PREVIEW_TURNS = 60;

type Choice = 'summary' | 'transcript' | 'both';

export class Export {
  private meeting: (Source & { dir: string }) | null = null;
  /** the meeting that the choice was made for */
  private dir = '';
  private drawn = '';
  private busy = false;
  private readonly desk: HTMLElement;
  private readonly leaf: HTMLElement;
  private readonly paper: HTMLElement;
  private readonly beyond: HTMLElement;
  private readonly choices: HTMLInputElement[];
  private readonly me: HTMLInputElement;
  private readonly formats: HTMLButtonElement[];
  private readonly problem: HTMLElement;
  private readonly saved: HTMLElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly o: { save(dir: string, format: Format, parts: Parts): Promise<Exported>; open(what: 'file' | 'folder'): void; name(name: string): void },
  ) {
    const find = <T extends HTMLElement>(q: string) => box.querySelector<T>(q)!;
    this.desk = find('.desk');
    this.leaf = find('.leaf');
    // on its own, so that the window's styles leave the page as it is printed
    const root = find('.print').attachShadow({ mode: 'open' });
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'paper.css';
    this.paper = el('div', 'paper', '');
    root.append(css, this.paper);
    this.beyond = find('.beyond');
    this.choices = [...box.querySelectorAll<HTMLInputElement>('[name="parts"]')];
    this.me = find('[name="me"]');
    this.problem = find('.problem');
    this.saved = find('.saved');
    this.formats = [...box.querySelectorAll<HTMLButtonElement>('[data-format]')];
    for (const b of this.formats) b.onclick = () => void this.save(b);
    for (const c of this.choices)
      c.onchange = () => {
        this.said(null);
        this.draw();
        this.desk.scrollTop = 0;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.leaf.animate([{ translate: '0 26px', opacity: 0.35 }, {}], { duration: 380, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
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
    if (meeting.minutes && !had) this.choose('summary');
    this.draw();
  }

  open(): void {
    const m = this.meeting;
    if (!m) return;
    if (m.dir !== this.dir) {
      this.dir = m.dir;
      this.choose(m.minutes ? 'summary' : 'transcript');
    }
    this.me.value = m.me;
    // asked for only while the app doesn't know it, and somebody would wonder who "You" is
    this.box.querySelector<HTMLElement>('.mine')!.hidden = !!m.me || !(m.lines.some((l) => speakerLabel(l) === 'You') || m.minutes?.tasks.some((t) => t.owner === 'You'));
    this.said(null);
    this.draw();
    this.box.showModal();
    this.desk.scrollTop = 0;
    this.formats.at(-1)!.focus();
  }

  private choose(it: Choice): void {
    for (const c of this.choices) c.checked = c.value === it;
  }

  private get parts(): Parts {
    const it = this.choices.find((c) => c.checked)?.value as Choice;
    return { summary: it !== 'transcript', transcript: it !== 'summary' };
  }

  private draw(): void {
    const m = this.meeting!;
    if (!m.minutes) this.choose('transcript');
    for (const c of this.choices) {
      c.disabled = !m.minutes && c.value !== 'transcript';
      c.parentElement!.title = c.disabled ? 'There is no summary of this meeting yet' : '';
    }
    const parts = this.parts;
    for (const b of this.formats) b.disabled = this.busy;
    const it = paper({ ...m, me: this.me.value }, parts);
    this.leaf.classList.toggle('many', parts.transcript);
    this.beyond.hidden = (it.turns?.length ?? 0) <= PREVIEW_TURNS;
    const html = page(it, PREVIEW_TURNS);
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
    if (!done || !('file' in done)) return this.saved.replaceChildren();
    const act = (label: string, what: 'file' | 'folder') => {
      const b = el('button', '', label);
      b.onclick = () => this.o.open(what);
      return b;
    };
    this.saved.replaceChildren(el('p', '', '', el('bdi', '', done.file)), act('Open', 'file'), act('Show in folder', 'folder'));
  }
}
