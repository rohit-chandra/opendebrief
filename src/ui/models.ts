// The choice of summary model (low, medium or high), and of speech model for English (most accurate or light).

import type { SummaryState } from '../main/minutes';
import type { SpeechState } from '../main/speech';
import type { Tier } from '../minutes/model';
import type { Quality } from '../model/speech';
import { Arriving, type Loading } from './arriving';
import { el } from './el';

export const TIER: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High' };
export const QUALITY: Record<Quality, string> = { best: 'Most accurate', light: 'Light' };
export const percent = (part: number) => `${Math.floor(part * 100)}%`;
export const progress = (s: SummaryState): string | null => (s.download ? `Downloading the ${TIER[s.download.tier].toLowerCase()} model, ${percent(s.download.part)}` : null);
export function speechLabel(s: SpeechState, setup: boolean): string {
  if (s.download) return s.download.part === 1 ? 'Unpacking the speech model' : `Downloading the speech model, ${percent(s.download.part)}`;
  return setup || s.models.find((m) => m.quality === s.choice)!.using ? QUALITY[s.choice] : 'Get the better one';
}

interface Card<T extends string> {
  id: T;
  title: string;
  tag?: string;
  about: string;
  needs: string;
  using: boolean;
  button: string;
  disabled: boolean;
  loading?: Loading;
}

abstract class Choice<T extends string> {
  private key = '';
  protected readonly arriving = new Arriving<T>();

  constructor(
    protected readonly box: HTMLDialogElement,
    private readonly choose: (id: T) => void,
  ) {
    // with braces: a handler that returns false undoes the click, and the switch in here could not be turned
    box.onclick = (e) => {
      if (e.target === box) box.close();
    };
    box.querySelector<HTMLElement>('.close')!.onclick = () => box.close();
  }

  open(): void {
    this.box.showModal();
  }

  protected draw(cards: Card<T>[], problem: string | null): void {
    // how far a download is changes all the time, and is put into the card that is there
    const key = JSON.stringify([cards.map((c) => ({ ...c, loading: c.loading?.step })), problem]);
    if (key !== this.key) {
      this.key = key;
      const error = this.box.querySelector<HTMLElement>('.problem')!;
      error.textContent = problem ?? '';
      error.hidden = !problem;
      const had = (document.activeElement as HTMLElement | null)?.dataset.tier;
      const cardOf = (id: string) => this.box.querySelector<HTMLElement>(`.tier:has([data-tier="${id}"])`);
      const heights = new Map(cards.map((c) => [c.id, cardOf(c.id)?.offsetHeight ?? 0]));
      this.box.querySelector('.tiers')!.replaceChildren(...cards.map((c) => this.card(c)));
      // the other cards stay where they are when the globe takes the place of the button
      for (const c of cards) if (c.loading) cardOf(c.id)!.style.minHeight = `${heights.get(c.id)}px`;
      if (had) this.box.querySelector<HTMLElement>(`[data-tier="${had}"]`)?.focus();
    }
    const on = cards.find((c) => c.loading);
    if (!on) return;
    this.box.querySelector('.loading .needs')!.textContent = on.loading!.note;
    this.arriving.say(on.title, on.loading!);
  }

  private card(c: Card<T>): HTMLElement {
    const text = [el('h3', '', c.title, ...(c.tag ? [el('span', 'tag', c.tag)] : [])), el('p', '', c.about), el('p', 'needs', c.loading?.note ?? c.needs)];
    if (c.loading) {
      this.arriving.element.dataset.tier = c.id;
      return el('div', 'tier using loading', '', ...text, this.arriving.element);
    }
    const b = el('button', '', c.button) as HTMLButtonElement;
    b.dataset.tier = c.id;
    b.disabled = c.disabled;
    b.ariaLabel = `${c.title}: ${c.button}`;
    b.onclick = () => this.choose(c.id);
    return el('div', `tier${c.using ? ' using' : ''}`, '', ...text, b);
  }
}

export class Models extends Choice<Tier> {
  show(s: SummaryState): void {
    const loading = this.arriving.show(s.models.map((m) => ({ ...m, id: m.tier })), s.download && { id: s.download.tier, part: s.download.part, unpacking: false }, () => this.show(this.last!));
    this.last = s;
    const cards = s.models.map((m) => {
      const using = s.using === m.tier;
      const button = using ? 'In use' : m.ready ? 'Use' : `Download ${(m.bytes / 1e9).toFixed(1)} GB`;
      const tag = m.recommended ? 'Fits this computer best' : m.fits ? undefined : 'May be too big for this computer';
      return { id: m.tier, title: TIER[m.tier], tag, about: m.about, needs: `${m.name}. Needs a computer with ${m.memory} GB of memory.`, using, button, disabled: using || !!s.download, loading: loading(m.tier) };
    });
    this.draw(cards, s.error);
  }
  private last?: SummaryState;
}

export class SpeechModels extends Choice<Quality> {
  /** setup: nothing is downloaded yet, so a choice only decides what the main button gets */
  show(s: SpeechState, setup: boolean, busy: boolean): void {
    const loading = this.arriving.show(s.models.map((m) => ({ ...m, id: m.quality })), s.download && { id: s.download.quality, part: s.download.part, unpacking: s.download.part === 1 }, () => this.show(...this.last!));
    this.last = [s, setup, busy];
    const cards = s.models.map((m) => {
      const chosen = s.choice === m.quality;
      const using = setup ? chosen : m.using;
      const size = `${Math.round(m.bytes / 1e6)} MB`;
      const button = using ? (setup ? 'Chosen' : 'In use') : setup || m.ready ? 'Use' : `Download ${size}`;
      return { id: m.quality, title: QUALITY[m.quality], tag: m.recommended ? 'Fits this computer best' : undefined, about: m.about, needs: `${m.name}, ${size}.`, using, button, disabled: (using && chosen) || !!s.download || busy, loading: loading(m.quality) };
    });
    this.draw(cards, s.error);
  }
  private last?: Parameters<SpeechModels['show']>;
}
