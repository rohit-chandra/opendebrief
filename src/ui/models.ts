// The choice of summary model (low, medium or high), and of speech model for English (most accurate or light).

import type { SummaryState } from '../main/minutes';
import type { SpeechState } from '../main/speech';
import type { Tier } from '../minutes/model';
import type { Quality } from '../model/speech';
import { AGENT, isAgent, type Agent } from '../agents/agents';
import { Arriving, type Loading } from './arriving';
import { el } from './el';

export const TIER: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High' };
export const agentName = (a: Agent) => (a === 'custom' ? 'Your own agent' : AGENT[a]);
export const writerLabel = (w: Tier | Agent) => (isAgent(w) ? agentName(w) : `${TIER[w]} model`);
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
  ) {}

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
  private readonly agents = this.box.querySelector<HTMLElement>('.agents')!;
  private readonly own = this.box.querySelector<HTMLDetailsElement>('.own')!;
  private readonly command = this.own.querySelector('input')!;
  private shown = '';

  constructor(
    box: HTMLDialogElement,
    use: (what: Tier | Agent, command?: string) => void,
    private readonly look: () => void,
  ) {
    super(box, use);
    this.useAgent = use;
    this.own.querySelector('form')!.onsubmit = (e) => {
      e.preventDefault();
      if (this.command.value.trim()) use('custom', this.command.value.trim());
    };
    this.command.oninput = () => this.last && this.owned(this.last);
  }
  private readonly useAgent: (what: Agent) => void;

  override open(): void {
    // one may have been installed since the last time
    this.look();
    if (this.last) this.command.value = this.last.agents.command;
    this.own.open = this.last?.using === 'custom';
    super.open();
  }

  private owned(s: SummaryState): void {
    const b = this.own.querySelector('button')!;
    const using = s.using === 'custom' && this.command.value.trim() === s.agents.command;
    b.textContent = using ? 'In use' : 'Use';
    b.disabled = using || !this.command.value.trim() || !!s.download;
    this.own.classList.toggle('using', s.using === 'custom');
  }

  /** the coding agents that are here, above the models */
  private showAgents(s: SummaryState): void {
    this.owned(s);
    const found = s.agents.found;
    // the one in use stays in the list when it is gone, so that it is clear why there are no summaries
    const all = [...(found ?? []), ...(isAgent(s.using) && s.using !== 'custom' && !found?.includes(s.using) ? [s.using] : [])];
    const key = JSON.stringify([all, found === null, s.using, !!s.download]);
    if (key === this.shown) return;
    this.shown = key;
    const had = (document.activeElement as HTMLElement | null)?.dataset.agent;
    this.agents.replaceChildren(
      ...all.map((id) => {
        const using = s.using === id;
        const b = el('button', '', using ? 'In use' : 'Use') as HTMLButtonElement;
        b.dataset.agent = id;
        b.disabled = using || !!s.download;
        b.ariaLabel = `${AGENT[id]}: ${b.textContent}`;
        b.onclick = () => this.useAgent(id);
        return el('div', `tier${using ? ' using' : ''}`, '', el('h3', '', AGENT[id]), el('p', '', found && !found.includes(id) ? 'It was not found on this computer any more.' : 'With the model and the sign-in you use there'), b);
      }),
      ...(all.length ? [] : [el('p', 'none', found ? 'None found yet. OpenCode, Claude Code, Codex, Gemini, Devin and Hermes appear here once their terminal version is installed.' : 'Looking for your coding agents')]),
    );
    if (had) this.agents.querySelector<HTMLElement>(`[data-agent="${had}"]`)?.focus();
  }

  show(s: SummaryState): void {
    this.showAgents(s);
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
