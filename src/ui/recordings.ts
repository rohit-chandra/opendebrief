// Recordings that become text: the question before, and at the bottom of the window how far it is. The recording's own shape is
// its progress bar.

import { LANGUAGES } from '../languages';
import type { Asking, RecordingsState } from '../main/recordings';
import type { AppState } from './state';
import { el } from './el';
import { length } from './when';

const SVG = 'http://www.w3.org/2000/svg';
const BARS = 56;

/** Bars like those of the floating recorder, as high as the recording is loud. Dots until that is known. */
export class Wave {
  readonly box: SVGSVGElement;
  private readonly paths: SVGPathElement[];

  constructor(id: string) {
    const make = (tag: string, attributes: Record<string, string>, ...children: Node[]) => {
      const e = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
      e.append(...children);
      return e;
    };
    const stop = (offset: string, cls: string) => make('stop', { offset, class: cls });
    this.paths = ['rest', 'done'].map((c) => make('path', { class: c, ...(c === 'done' ? { stroke: `url(#${id})` } : {}) }) as SVGPathElement);
    this.box = make('svg', { class: 'wave', viewBox: `0 0 ${BARS * 6} 48`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, make('defs', {}, make('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: '0', x2: String(BARS * 6), y1: '0', y2: '0' }, stop('0', 'a'), stop('0.35', 'b'), stop('0.7', 'c'), stop('1', 'd'))), ...this.paths) as SVGSVGElement;
    this.show([], 0);
  }

  /** part: how much of it has its colours */
  show(loud: readonly number[], part: number): void {
    const bars = Array.from({ length: BARS }, (_, i) => {
      const h = 0.5 + 21 * (loud[i] ?? 0);
      return `M${i * 6 + 3} ${(24 - h).toFixed(1)}V${(24 + h).toFixed(1)}`;
    }).join('');
    // as a style, so that the bars grow instead of jumping
    for (const p of this.paths) p.style.setProperty('d', `path("${bars}")`);
    this.box.style.setProperty('--part', String(part));
  }
}

/** "about 5 minutes left" */
export function left(ms: number): string {
  if (ms < 50_000) return 'less than a minute left';
  const min = Math.round(ms / 60_000);
  if (min < 60) return `about ${Math.max(1, min)} ${min <= 1 ? 'minute' : 'minutes'} left`;
  return `about ${length(ms)} left`;
}

export function languages(): HTMLOptionElement[] {
  const called = new Intl.DisplayNames(['en'], { type: 'language' });
  const all = LANGUAGES.map((l) => new Option(called.of(l.split('-')[0]), l)).sort((a, b) => a.text.localeCompare(b.text));
  return [new Option('Detect it', 'auto'), ...all];
}

const two = (n: number) => String(n).padStart(2, '0');
/** as a date field wants it, in this computer's time */
const local = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

interface Ways {
  do(what: 'back' | 'forget' | 'cancel' | 'open' | 'away'): void;
  begin(id: number, answer: { title: string; startedAt: number; language: string }): void;
}

/** The question before a recording is written down */
export class AskRecording {
  private readonly wave = new Wave('wave-ask');
  private readonly form: HTMLFormElement;
  private readonly title: HTMLInputElement;
  private readonly at: HTMLInputElement;
  private readonly language: HTMLSelectElement;
  private asked: Asking | null = null;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly ways: Ways,
  ) {
    this.form = box.querySelector('form')!;
    this.title = box.querySelector('#bring-name')!;
    this.at = box.querySelector('#bring-at')!;
    this.language = box.querySelector('select')!;
    this.language.append(...languages());
    box.querySelector('.shape')!.prepend(this.wave.box);
    box.onclick = (e) => {
      if (e.target === box) this.ways.do('forget');
    };
    box.oncancel = (e) => {
      e.preventDefault();
      this.ways.do('forget');
    };
    box.querySelector<HTMLElement>('.close')!.onclick = () => this.ways.do('forget');
    box.querySelector<HTMLElement>('.earlier')!.onclick = () => this.ways.do('back');
    this.form.onsubmit = (e) => {
      e.preventDefault();
      const a = this.asked;
      if (a?.seconds == null) return;
      const at = new Date(this.at.value).getTime();
      // the field has no seconds, so an unchanged one keeps the exact time
      const same = this.at.value === local(a.startedAt) || Number.isNaN(at);
      this.ways.begin(a.id, { title: this.title.value, startedAt: same ? a.startedAt : at, language: this.language.value });
    };
  }

  show(a: Asking | null, language: string): void {
    const before = this.asked;
    this.asked = a;
    if (!a) {
      if (this.box.open) this.box.close();
      return;
    }
    const file = a.kind === 'file';
    const set = (cls: string, text: string) => {
      this.box.querySelector(cls)!.textContent = text;
    };
    if (before?.id !== a.id) {
      this.title.value = a.title;
      this.language.value = language;
      set('h2', file ? 'Bring in a recording' : a.first ? 'Write the transcript' : 'Write the transcript again');
      set('.about', file ? 'It becomes a meeting like any other, with a transcript, a summary and tasks. Voices are told apart, and you can name them afterwards.' : a.first ? 'This recording broke off before its text was written. The sound is there, so the text can still be made from it, with a summary and tasks.' : 'From the saved sound, with the speech model you use now. Names you corrected stay, and the summary is written again. The text you have now is kept, so you can bring it back.');
      this.box.querySelector<HTMLElement>('.of-file')!.hidden = !file;
      this.box.querySelector<HTMLElement>('.earlier')!.hidden = !a.earlier;
      this.box.dataset.kind = a.kind;
    }
    // the start is known better once the length is
    if (before?.id !== a.id || (this.at.value === local(before.startedAt) && before.startedAt !== a.startedAt)) this.at.value = local(a.startedAt);
    set('button.do', file || a.first ? 'Write it down' : 'Write it again');
    this.wave.show(a.wave, 1);
    set('.long', a.seconds === null ? 'Looking at the sound' : length(a.seconds * 1000));
    set('.file', file ? a.name : a.title);
    this.box.querySelector<HTMLButtonElement>('button.do')!.disabled = a.seconds === null;
    if (!this.box.open) this.box.showModal();
  }
}

/** The strip at the bottom of the window */
export class Strip {
  private readonly wave = new Wave('wave-strip');
  private readonly title = el('p', 'title', '');
  private readonly about = el('p', 'about', '');
  private readonly buttons = el('div', 'acts', '');
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Ways,
  ) {
    this.title.setAttribute('role', 'status');
    box.append(this.wave.box, el('div', 'text', '', this.title, this.about), this.buttons);
  }

  /** open: the folder of the meeting in the window */
  show(s: RecordingsState, view: string, open: string | null): void {
    const { job, ready, error } = s;
    this.box.hidden = view === 'live' || !(job || ready || error);
    if (this.box.hidden) return;
    this.box.dataset.step = error ? 'error' : job ? job.step : 'ready';
    const put = (e: HTMLElement, text: string) => {
      if (e.textContent !== text) e.textContent = text;
    };
    if (error) {
      put(this.title, error);
      put(this.about, job ? `“${job.title}” is still being written down.` : '');
    } else if (job) {
      put(this.title, job.kind === 'again' && !job.first ? `Writing “${job.title}” again` : `Writing down “${job.title}”`);
      const percent = `${Math.floor(job.part * 100)}%`;
      const more = s.waiting ? `, ${s.waiting} more waiting` : '';
      put(this.about, job.step === 'models' ? (job.part < 1 ? `Getting the model for this language, ${percent}` : 'Unpacking the model for this language') : job.step === 'paused' ? `${percent}. Goes on when your computer is done with something else${more}` : job.step === 'saving' ? 'Saving' : `${percent}${job.leftMs === null ? '' : `, ${left(job.leftMs)}`}${more}`);
      this.box.title = job.words;
    } else if (ready) {
      put(this.title, ready.earlier ? `“${ready.title}” has its new text` : `“${ready.title}” is ready`);
      put(this.about, ready.earlier ? `${lines(ready.lines)} now, ${ready.was} before. The earlier text is kept.` : ready.lines ? lines(ready.lines) : 'Nothing was heard in it.');
    }
    if (error || !job) this.box.title = '';
    this.wave.show(job?.wave ?? ready?.wave ?? [], job && job.step !== 'models' ? job.part : ready && !error ? 1 : 0);
    const key = [this.box.dataset.step === 'error' ? 'error' : job ? 'job' : 'ready', ready?.kind, ready?.dir, open].join();
    if (key === this.key) return;
    this.key = key;
    const button = (label: string, cls: string, what: Parameters<Ways['do']>[0]) => {
      const b = el('button', cls, label);
      b.onclick = () => this.ways.do(what);
      return b;
    };
    const away = button('', 'quiet cross', 'away');
    away.ariaLabel = away.title = 'Close';
    away.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    this.buttons.replaceChildren(...(error ? [away] : job ? [button('Stop', 'quiet', 'cancel')] : [...(ready!.dir !== open ? [button('Open', 'do', 'open')] : []), ...(ready!.earlier ? [button('Undo', 'quiet', 'back')] : []), away]));
  }
}
const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

/** A file may be dropped anywhere in the window. */
export function drops(cover: HTMLElement, allowed: () => boolean, bring: (files: File[]) => void): void {
  let inside = 0;
  const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const show = (on: boolean) => {
    cover.hidden = !on;
  };
  document.addEventListener('dragenter', (e) => {
    if (!has(e)) return;
    inside++;
    show(allowed());
  });
  document.addEventListener('dragleave', (e) => {
    if (has(e) && --inside <= 0) {
      inside = 0;
      show(false);
    }
  });
  document.addEventListener('dragover', (e) => {
    if (!has(e)) return;
    // also where it can't be used: otherwise the window would open the file
    e.preventDefault();
    e.dataTransfer!.dropEffect = allowed() ? 'copy' : 'none';
  });
  document.addEventListener('drop', (e) => {
    if (!has(e)) return;
    e.preventDefault();
    inside = 0;
    show(false);
    if (allowed()) bring([...e.dataTransfer!.files]);
  });
}

export const canBring = (s: AppState | undefined): boolean => s?.phase === 'idle' && !s.guide;
