// The page where AI assistants get to read the past meetings: a taste of what that gives, the switch, and one button for each assistant.

import type { Assistant, AssistantsState } from '../main/assistants';
import { el } from './el';

export const ABOUT: Record<Assistant, { title: string; about: string; button: string; is: RegExp }> = {
  opencode: { title: 'OpenCode', about: 'Open source, with the AI model you choose', button: 'Copy command', is: /opencode/i },
  'claude-code': { title: 'Claude Code', about: 'From Anthropic', button: 'Copy command', is: /^claude.*code/i },
  codex: { title: 'Codex', about: 'From OpenAI', button: 'Copy command', is: /codex/i },
  gemini: { title: 'Gemini', about: 'From Google', button: 'Copy command', is: /gemini/i },
  devin: { title: 'Devin', about: 'From Cognition', button: 'Copy command', is: /devin/i },
  hermes: { title: 'Hermes', about: 'From Nous Research', button: 'Copy command', is: /hermes/i },
  claude: { title: 'Claude', about: 'The app on your computer', button: 'Add', is: /^claude(?!.*code)/i },
  cursor: { title: 'Cursor', about: 'The code editor', button: 'Add', is: /cursor/i },
  vscode: { title: 'VS Code', about: 'With Copilot', button: 'Add', is: /visual studio code|vs ?code/i },
  other: { title: 'Another assistant', about: 'Any that speaks MCP', button: 'Copy settings', is: /^/ },
};
/** what can be asked, and where the answer comes from */
const TASTES = [
  ['What did I promise Priya?', 'To fix the payment form by Friday.', 'Release planning, 12:40'],
  ['Write to Tom about the new price', 'Hi Tom, as agreed on Thursday, the team plan goes to 45 dollars.', 'Pricing review, 08:15'],
  ['Which calls had login problems?', 'Two: the outage on Tuesday, and the demo for Ana.', 'Sign-in problems, 00:02'],
];
const TASTE_MS = 5600;
const LOOK_MS = 1500;

export const assistantsLabel = (s: AssistantsState) => (s.on ? 'On' : 'Choose an assistant');

/** the last to read as each assistant, and when. Whoever has no button of their own is under "Another assistant" */
export function readers(s: AssistantsState): Map<Assistant, [string, number]> {
  const read = new Map<Assistant, [string, number]>();
  for (const [name, at] of Object.entries(s.seen)) {
    const id = s.offers.find((a) => ABOUT[a].is.test(name))!;
    if (!read.has(id)) read.set(id, [name, at]);
  }
  return read;
}

export class AssistantsPage {
  private key = '';
  private taste = 0;
  private timers: number[] = [];
  private readonly on: HTMLInputElement;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly say: (what: Assistant | 'on' | 'off' | 'open' | 'look') => void,
  ) {
    this.on = box.querySelector('input')!;
    this.on.onchange = () => say(this.on.checked ? 'on' : 'off');
    box.onclose = () => this.timers.forEach(clearInterval);
  }

  open(): void {
    this.say('open');
    this.next();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.timers = [...(still ? [] : [window.setInterval(() => this.next(), TASTE_MS)]), window.setInterval(() => this.say('look'), LOOK_MS)];
    this.box.showModal();
  }

  private next(): void {
    const [asked, answer, from] = TASTES[this.taste++ % TASTES.length];
    this.box.querySelector('.taste')!.replaceChildren(el('p', 'asked', asked), el('div', 'told', '', el('span', 'orb', ''), el('p', '', answer, el('span', 'from', from))));
  }

  show(s: AssistantsState): void {
    if (!this.box.open) return;
    this.on.checked = s.on;
    const read = readers(s);
    const rows = s.offers.map((id) => {
      const by = read.get(id);
      // once it has read something, it is connected and needs no advice
      return { id, read: by, last: by ? ago(by[1]) : '', said: s.said?.to === id && s.said.at > (by?.[1] ?? 0) ? s.said : null };
    });
    const key = JSON.stringify([s.on, rows]);
    if (key === this.key) return;
    this.key = key;
    const list = this.box.querySelector<HTMLElement>('.assistants')!;
    list.inert = !s.on;
    list.classList.toggle('off', !s.on);
    const had = (document.activeElement as HTMLElement | null)?.dataset.assistant;
    list.replaceChildren(
      ...rows.map(({ id, read, last, said }) => {
        const { title, button } = ABOUT[id];
        const b = el('button', '', button) as HTMLButtonElement;
        b.dataset.assistant = id;
        b.ariaLabel = `${title}: ${button}`;
        b.onclick = () => this.say(id);
        const line = said ? el('p', said.bad ? 'problem' : 'next', said.text) : read ? el('p', 'read', `${id === 'other' ? `${read[0]} read` : 'Read'} your meetings ${last}`) : null;
        return el('div', `assistant${read ? ' known' : ''}`, '', el('h3', '', title), ...(line ? [line] : []), b);
      }),
    );
    if (had) list.querySelector<HTMLElement>(`button[data-assistant="${had}"]`)?.focus();
  }
}

function ago(at: number): string {
  const min = Math.floor((Date.now() - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return min === 1 ? 'a minute ago' : `${min} minutes ago`;
  return `on ${new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`;
}
