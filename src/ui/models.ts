// The choice of summary model: low, medium or high.

import type { SummaryState } from '../main/minutes';
import type { Tier } from '../minutes/model';
import { el } from './el';

export const TIER: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High' };
export const progress = (s: SummaryState): string | null => (s.download ? `Downloading the ${TIER[s.download.tier].toLowerCase()} model, ${Math.floor(s.download.part * 100)}%` : null);

export class Models {
  private key = '';

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly choose: (tier: Tier) => void,
  ) {
    box.onclick = (e) => e.target === box && box.close();
  }

  open(): void {
    this.box.showModal();
  }

  show(s: SummaryState): void {
    const { meeting: _, ...rest } = s;
    const key = JSON.stringify(rest);
    if (key === this.key) return;
    this.key = key;
    const error = this.box.querySelector<HTMLElement>('#models-error')!;
    error.textContent = s.error ?? '';
    error.hidden = !s.error;
    const had = (document.activeElement as HTMLElement | null)?.dataset.tier;
    this.box.querySelector('#tiers')!.replaceChildren(...s.models.map((m) => this.card(s, m)));
    if (had) this.box.querySelector<HTMLElement>(`button[data-tier="${had}"]`)?.focus();
  }

  private card(s: SummaryState, m: SummaryState['models'][number]): HTMLElement {
    const loading = s.download?.tier === m.tier;
    const using = s.using === m.tier;
    const size = `${(m.bytes / 1e9).toFixed(1)} GB`;
    const b = el('button', '', loading ? `${Math.floor(s.download!.part * 100)}%` : using ? 'In use' : m.ready ? 'Use' : `Download ${size}`) as HTMLButtonElement;
    b.dataset.tier = m.tier;
    b.disabled = using || !!s.download;
    b.ariaLabel = `${TIER[m.tier]}: ${b.textContent}`;
    b.onclick = () => this.choose(m.tier);
    const tag = m.recommended ? [el('span', 'tag', 'Fits this computer best')] : !m.fits ? [el('span', 'tag', 'May be too big for this computer')] : [];
    return el('div', `tier${using ? ' using' : ''}`, '', el('h3', '', TIER[m.tier], ...tag), el('p', '', m.about), el('p', 'needs', `${m.name}. Needs a computer with ${m.memory} GB of memory.`), b);
  }
}
