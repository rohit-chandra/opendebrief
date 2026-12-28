// The guided setup of a new installation: one question at a time, like a carousel, and then the home page. The downloads run
// beside the questions, so there is little left to wait for at the end.

import { AGENT, isAgent, type Agent } from '../agents/agents';
import type { Assistant } from '../main/assistants';
import type { SpeechState } from '../main/speech';
import type { SummaryState } from '../main/minutes';
import type { Tier } from '../minutes/model';
import type { Quality } from '../model/speech';
import { ABOUT, readers } from './assistants';
import { el } from './el';
import { percent, progress, QUALITY, TIER } from './models';
import type { AppState, Bridge } from './state';

export type Step = 'language' | 'speech' | 'name' | 'assistants' | 'summaries' | 'calendar' | 'itself' | 'wait';
type Facts = Pick<AppState, 'phase' | 'language'>;

/** Only English has two speech models to choose from, and the last page is there only while something is missing. */
export function stepsOf(s: Facts): Step[] {
  return ['language', ...(s.language === 'en' ? ['speech' as const] : []), 'name', 'assistants', 'summaries', 'calendar', 'itself', ...(s.phase === 'setup' ? ['wait' as const] : [])];
}
/** the speech model is fetched once nothing asked later can change which one it is */
export const settled = (step: Step, s: Facts): boolean => step === (s.language === 'en' ? 'speech' : 'language');

const gigabytes = (bytes: number) => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** One line for the download that is running, or null. `counts`: the globe already says how far the first download is. */
function downloading(s: AppState, counts: boolean): string | null {
  if (s.progress) return s.progress.step === 'unpack' ? 'Unpacking the speech model' : counts ? 'Downloading the speech model' : `Downloading the speech model, ${percent(s.progress.part)}`;
  if (s.speech.download) return s.speech.download.part === 1 ? 'Unpacking the speech model' : `Downloading the speech model, ${percent(s.speech.download.part)}`;
  return progress(s.summary);
}

interface Option {
  id: string;
  title: string;
  tag?: string;
  about: string;
  size: string;
}

export class Guide {
  private at: Step = 'language';
  private state?: AppState;
  private quality?: Quality;
  /** who writes the summaries, once that was chosen here */
  private writer?: Tier | Agent | 'none';
  private assistant: Assistant | 'none' = 'none';
  private readonly drawn = new Map<HTMLElement, string>();
  private readonly pages: HTMLElement;
  private readonly name: HTMLInputElement;
  private readonly back: HTMLButtonElement;
  private readonly next: HTMLButtonElement;

  constructor(
    private readonly box: HTMLFormElement,
    private readonly app: Bridge,
    /** the globe above the pages has room for a percentage in it */
    private readonly counts: () => boolean,
  ) {
    this.pages = this.find('.pages');
    this.name = this.find('#name');
    this.back = this.find('.back');
    this.next = this.find('.next');
    this.back.onclick = () => {
      const steps = stepsOf(this.state!);
      const i = steps.indexOf(this.at);
      if (i > 0) this.go(steps[i - 1]);
      else void app.call('guided');
    };
    box.onsubmit = (e) => {
      e.preventDefault();
      this.forward();
    };
    box.oninput = (e) => {
      const { name, value } = e.target as HTMLInputElement;
      if (name === 'tier') this.writer = value as Tier | Agent | 'none';
      if (this.state) this.draw(this.state);
    };
    // the text of a page can wrap differently, and then it needs another height
    const sizes = new ResizeObserver(() => this.fit());
    for (const page of this.pages.children) sizes.observe(page.firstElementChild!);
  }

  /** from the first page again */
  begin(): void {
    this.at = 'language';
    this.quality = this.writer = undefined;
    this.assistant = 'none';
    this.state = undefined;
    // what was said about an assistant earlier is over
    void this.app.assistants('open');
    void this.app.agents();
  }

  show(s: AppState): void {
    const first = !this.state;
    this.state = s;
    const steps = stepsOf(s);
    // what the last page waited for is here
    if (this.at === 'wait' && s.phase !== 'setup') return void this.app.call('guided');
    if (!steps.includes(this.at)) this.at = steps[0];
    this.draw(s);
    if (first) this.focus();
  }

  private forward(): void {
    const s = this.state!;
    const steps = stepsOf(s);
    if (this.at === 'wait') return void this.app.call(this.failed(s) ? 'setup' : 'guided');
    if (this.at === 'speech' && !this.busy(s) && this.quality && this.quality !== s.speech.choice) void this.app.setSpeech(this.quality);
    if (settled(this.at, s)) void this.app.call('setup');
    if (this.at === 'name') void this.app.setName(this.name.value);
    const tier = this.chosen(s.summary);
    if (this.at === 'summaries' && !s.summary.download && tier !== 'none' && tier !== s.summary.using) void this.app.setModel(tier);
    if (this.at === 'assistants' && this.assistant !== 'none' && !this.told(s)) return void this.connect(this.assistant);
    const then = steps[steps.indexOf(this.at) + 1];
    if (then) this.go(then);
    else void this.app.call('guided');
  }

  /** the page stays, and says what to do in the assistant itself */
  private async connect(to: Assistant): Promise<void> {
    if (!this.state!.assistants.on) await this.app.assistants('on');
    await this.app.assistants(to);
  }
  /** the chosen assistant was told about OpenDebrief, or its command was copied */
  private readonly told = (s: AppState) => s.assistants.said?.to === this.assistant && !s.assistants.said.bad;

  private go(to: Step): void {
    this.at = to;
    this.draw(this.state!);
    this.focus();
  }

  /** says the new page to a screen reader, and lets the name be typed at once. The page is still sliding in, so nothing may scroll to it */
  private focus(): void {
    const to = this.at === 'name' ? this.name : this.page(this.at).querySelector<HTMLElement>('h1')!;
    to.focus({ preventScroll: true });
  }

  private readonly failed = (s: AppState) => s.phase === 'setup' && !s.progress;
  private readonly busy = (s: AppState) => !!s.progress || !!s.speech.download;
  /** what was picked here, or what is used already, or the coding agent from the page before, or the model that fits this computer */
  private chosen(s: SummaryState): Tier | Agent | 'none' {
    const before = this.assistant;
    return s.download?.tier ?? this.writer ?? s.using ?? (isAgent(before) && s.agents.found?.includes(before) ? before : undefined) ?? s.models.find((m) => m.recommended)!.tier;
  }

  private draw(s: AppState): void {
    const steps = stepsOf(s);
    const i = steps.indexOf(this.at);
    const asked = steps.filter((x) => x !== 'wait');
    for (const page of this.pages.children as unknown as HTMLElement[]) {
      const step = page.dataset.step as Step;
      page.hidden = !steps.includes(step);
      page.inert = step !== this.at;
      page.ariaLabel = step === 'wait' ? 'The last step' : `Step ${asked.indexOf(step) + 1} of ${asked.length}`;
    }
    this.pages.style.setProperty('--at', String(i));

    this.quality = this.read<Quality>('quality') ?? this.quality;
    this.assistant = this.read<Assistant | 'none'>('assistant') ?? this.assistant;
    this.options('assistants', 'assistant', this.assistants(s), this.assistant, false);
    const said = s.assistants.said?.to === this.assistant ? s.assistants.said : null;
    this.text('.said', said?.text ?? '');
    this.find('.said').classList.toggle('problem', !!said?.bad);
    this.options('speech', 'quality', this.speeches(s.speech), s.speech.download?.quality ?? this.quality ?? s.speech.choice, this.busy(s));
    this.options('summaries', 'tier', this.summaries(s.summary), this.chosen(s.summary), !!s.summary.download);

    // without a summary there is nothing to put in an email
    this.pages.classList.toggle('no-summary', this.chosen(s.summary) === 'none');

    const dots = this.find('.dots');
    if (dots.children.length !== asked.length) dots.replaceChildren(...asked.map(() => el('i', '', '')));
    [...dots.children].forEach((d, k) => (d.className = k === i ? 'now' : k < i ? 'past' : ''));

    const waits = this.at === 'wait';
    const done = this.page('wait').querySelector('progress')!;
    const failed = this.failed(s);
    this.text('.how-far', failed ? 'The download stopped' : s.progress?.step === 'unpack' ? 'Unpacking, about 2 minutes' : this.counts() ? 'Almost ready' : `Almost ready: ${percent(s.progress?.part ?? 0)}`);
    this.text('.what-then', failed ? 'Nothing you chose is lost. Try again, or go back to change something.' : 'The speech model is still on its way. The home page opens by itself when it is here.');
    done.hidden = failed;
    if (s.progress?.step === 'unpack') done.removeAttribute('value');
    else done.value = s.progress?.part ?? 0;

    this.back.hidden = i === 0 && s.guide === 'first';
    this.text('.back span', i === 0 ? 'Close' : 'Back');
    this.back.querySelector('svg')!.toggleAttribute('hidden', i === 0);
    this.next.textContent = this.label(s, i === asked.length - 1 && !steps.includes('wait'));
    this.next.classList.toggle('do', !waits || failed);
    this.text('.running', (waits ? progress(s.summary) : downloading(s, this.counts())) ?? s.summary.error ?? this.soon(s) ?? '');
    this.fit();
  }

  private label(s: AppState, last: boolean): string {
    if (this.at === 'wait') return this.failed(s) ? 'Try again' : 'Go to the home page';
    if (this.at === 'name' && !this.name.value.trim()) return 'Skip';
    if (this.at === 'assistants' && this.assistant !== 'none' && !this.told(s)) return ABOUT[this.assistant].button;
    if (this.at === 'calendar' && s.calendar.step === 'off') return 'Skip';
    return last ? 'Finish' : 'Continue';
  }

  /** what Continue will fetch, said before it is pressed */
  private soon(s: AppState): string | null {
    const behind = (bytes: number) => `Continue downloads ${gigabytes(bytes)}. You can go on meanwhile.`;
    if (this.at === 'language' && s.language !== 'en' && s.phase === 'setup') return behind(s.download);
    if (this.at === 'speech') {
      const of = (quality: Quality) => s.speech.models.find((x) => x.quality === quality)!;
      const m = of(this.quality ?? s.speech.choice);
      const now = of(s.speech.choice);
      // the first download also has the small model for the voices
      const voices = s.phase === 'setup' ? s.download - (now.ready ? 0 : now.bytes) : 0;
      return m.ready ? null : behind(m.bytes + voices);
    }
    const tier = this.chosen(s.summary);
    const m = s.summary.models.find((x) => x.tier === tier);
    return this.at === 'summaries' && m && !m.ready ? behind(m.bytes) : null;
  }

  private speeches(s: SpeechState): Option[] {
    const fits = s.models.find((m) => m.recommended)?.quality ?? 'best';
    return s.models.map((m) => ({ id: m.quality, title: QUALITY[m.quality], tag: m.quality === fits ? 'Fits this computer best' : undefined, about: m.about, size: m.ready ? 'Already here' : gigabytes(m.bytes) }));
  }
  private summaries(s: SummaryState): Option[] {
    const models: Option[] = s.models.map((m) => ({ id: m.tier, title: TIER[m.tier], tag: m.recommended ? 'Fits this computer best' : m.fits ? undefined : 'May be too big for this computer', about: m.about, size: m.ready ? 'Already here' : gigabytes(m.bytes) }));
    const agents = [...(s.agents.found ?? []), ...(isAgent(s.using) && !s.agents.found?.includes(s.using) ? [s.using] : [])];
    const byAgent: Option[] = agents.map((id) => ({ id, title: AGENT[id], tag: id === this.assistant ? 'Your choice' : undefined, about: 'Sends the transcript to its AI model, and can make your Jira tickets.', size: 'No download' }));
    const all = [...byAgent, ...models];
    return s.using ? all : [...all, { id: 'none', title: 'Not now', about: 'You get the transcript only. You can add summaries later.', size: '' }];
  }
  private assistants(s: AppState): Option[] {
    const read = readers(s.assistants);
    const offers = s.assistants.offers.map((id) => ({ id, title: ABOUT[id].title, tag: read.has(id) ? 'Connected' : undefined, about: ABOUT[id].about, size: '' }));
    return [...offers, { id: 'none', title: 'Not now', about: s.assistants.on ? 'Nothing changes' : 'It stays off', size: '' }];
  }

  private options(step: Step, group: string, options: Option[], chosen: string, disabled: boolean): void {
    const list = this.page(step).querySelector<HTMLElement>('.options-list')!;
    const key = JSON.stringify([options, disabled]);
    if (this.drawn.get(list) !== key) {
      this.drawn.set(list, key);
      const had = list.contains(document.activeElement);
      list.replaceChildren(
        ...options.map((o) => {
          const radio = el('input', '', '') as HTMLInputElement;
          Object.assign(radio, { type: 'radio', name: group, value: o.id, disabled });
          return el('label', 'option', '', radio, el('span', 'title', o.title, ...(o.tag ? [el('span', 'tag', o.tag)] : [])), el('span', 'size', o.size), el('span', 'about', o.about));
        }),
      );
      if (had) list.querySelector<HTMLElement>(`[value="${chosen}"]`)?.focus({ preventScroll: true });
    }
    list.querySelector<HTMLInputElement>(`[value="${chosen}"]`)!.checked = true;
  }
  private read<T extends string>(group: string): T | undefined {
    return this.box.querySelector<HTMLInputElement>(`input[name="${group}"]:checked:enabled`)?.value as T | undefined;
  }

  /** the pages are only as high as the one that shows, and the globe gets the rest of the window */
  private fit(): void {
    this.pages.parentElement!.style.height = `${this.page(this.at).scrollHeight}px`;
  }

  private page(step: Step): HTMLElement {
    return this.find(`[data-step="${step}"]`);
  }
  private find<T extends HTMLElement>(what: string): T {
    return this.box.querySelector<T>(what)!;
  }
  private text(what: string, value: string): void {
    const e = this.find(what);
    if (e.textContent !== value) e.textContent = value;
  }
}
