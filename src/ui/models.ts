// The choice of summary model (low, medium or high), and of speech model for English (most accurate or light).

import type { SummaryState } from '../main/minutes';
import type { SpeechState } from '../main/speech';
import type { Tier } from '../minutes/model';
import type { Quality } from '../model/speech';
import { el } from './el';

export const TIER: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High' };
export const QUALITY: Record<Quality, string> = { best: 'Most accurate', light: 'Light' };
const percent = (part: number) => `${Math.floor(part * 100)}%`;
export const progress = (s: SummaryState): string | null => (s.download ? `Downloading the ${TIER[s.download.tier].toLowerCase()} model, ${percent(s.download.part)}` : null);
export function speechLabel(s: SpeechState, setup: boolean): string {
  if (s.download) return s.download.part === 1 ? 'Unpacking the speech model' : `Downloading the speech model, ${percent(s.download.part)}`;
  return setup || s.models.find((m) => m.quality === s.choice)!.using ? `Speech model: ${QUALITY[s.choice]}` : 'Get the better English model';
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
}

abstract class Choice<T extends string> {
  private key = '';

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
    const key = JSON.stringify([cards, problem]);
    if (key === this.key) return;
    this.key = key;
    const error = this.box.querySelector<HTMLElement>('.problem')!;
    error.textContent = problem ?? '';
    error.hidden = !problem;
    const had = (document.activeElement as HTMLElement | null)?.dataset.tier;
    this.box.querySelector('.tiers')!.replaceChildren(...cards.map((c) => this.card(c)));
    if (had) this.box.querySelector<HTMLElement>(`button[data-tier="${had}"]`)?.focus();
  }

  private card(c: Card<T>): HTMLElement {
    const b = el('button', '', c.button) as HTMLButtonElement;
    b.dataset.tier = c.id;
    b.disabled = c.disabled;
    b.ariaLabel = `${c.title}: ${c.button}`;
    b.onclick = () => this.choose(c.id);
    return el('div', `tier${c.using ? ' using' : ''}`, '', el('h3', '', c.title, ...(c.tag ? [el('span', 'tag', c.tag)] : [])), el('p', '', c.about), el('p', 'needs', c.needs), b);
  }
}

export class Models extends Choice<Tier> {
  show(s: SummaryState): void {
    const cards = s.models.map((m) => {
      const using = s.using === m.tier;
      const button = s.download?.tier === m.tier ? percent(s.download.part) : using ? 'In use' : m.ready ? 'Use' : `Download ${(m.bytes / 1e9).toFixed(1)} GB`;
      const tag = m.recommended ? 'Fits this computer best' : m.fits ? undefined : 'May be too big for this computer';
      return { id: m.tier, title: TIER[m.tier], tag, about: m.about, needs: `${m.name}. Needs a computer with ${m.memory} GB of memory.`, using, button, disabled: using || !!s.download };
    });
    this.draw(cards, s.error);
  }
}

export class SpeechModels extends Choice<Quality> {
  /** setup: nothing is downloaded yet, so a choice only decides what the main button gets */
  show(s: SpeechState, setup: boolean, busy: boolean): void {
    const cards = s.models.map((m) => {
      const chosen = s.choice === m.quality;
      const using = setup ? chosen : m.using;
      const size = `${Math.round(m.bytes / 1e6)} MB`;
      const button = s.download?.quality === m.quality ? (s.download.part === 1 ? 'Unpacking' : percent(s.download.part)) : using ? (setup ? 'Chosen' : 'In use') : setup || m.ready ? 'Use' : `Download ${size}`;
      return { id: m.quality, title: QUALITY[m.quality], tag: m.recommended ? 'Fits this computer best' : undefined, about: m.about, needs: `${m.name}, ${size}.`, using, button, disabled: (using && chosen) || !!s.download || busy };
    });
    this.draw(cards, s.error);
  }
}
