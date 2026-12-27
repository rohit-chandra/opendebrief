// The follow-up email: the card on top of a summary, and the sheet where the email is read and changed before it opens in the user's own email.

import type { Way } from '../email/email';
import type { Draft, EmailState, Opened } from '../main/email';
import { el } from './el';
import { day } from './when';

export interface EmailWays {
  use(way: Way): void;
  /** null: back to the draft made from the summary */
  save(dir: string, typed: { subject: string; body: string } | null): Promise<void>;
  send(dir: string): Promise<Opened>;
  copy(dir: string): Promise<void>;
}

const NAMES: Record<Way, [chip: string, button: string]> = { app: ['Email app', 'Open in my email app'], outlook: ['Outlook on the web', 'Open in Outlook'], gmail: ['Gmail', 'Open in Gmail'] };
/** what is typed is saved after a pause this long */
const PAUSE_MS = 400;

const ENVELOPE = `<svg aria-hidden="true" viewBox="0 0 56 48" width="56" height="48">
  <path class="back" d="M6 18h44v22a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"/>
  <path class="flap" d="M6 18h44L30 33.4a3.4 3.4 0 0 1-4 0z"/>
  <g class="page"><rect x="12" y="13" width="32" height="28" rx="3"/><path d="M17 20h14M17 25h22M17 30h18"/></g>
  <path class="front" d="M6 19.5 26 34.4a3.4 3.4 0 0 0 4 0L50 19.5V40a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"/>
</svg>`;

/** on top of the summary */
export function letter(d: Draft, open: () => void): HTMLElement {
  const b = el('button', `letter${d.opened ? ' opened' : ''}`, '');
  b.innerHTML = ENVELOPE;
  b.append(
    el('span', 'about', '', el('b', '', d.opened ? 'Follow-up email opened' : 'Your follow-up email is ready'), el('span', '', d.opened ? `${day(Date.parse(d.opened))}, in your own email` : 'Check it, then send it from your own email')),
    el('span', 'go', d.opened ? 'Open again' : 'Check it'),
  );
  b.onclick = open;
  return b;
}

export class EmailSheet {
  private state?: EmailState;
  /** the meeting whose email is on the sheet */
  private dir: string | null = null;
  private timer?: number;
  /** saves on their way: until they arrive, what the app says about the text is older than what is typed */
  private saving = 0;
  private readonly subject: HTMLInputElement;
  private readonly body: HTMLTextAreaElement;
  private readonly hints: HTMLElement;
  private readonly over: HTMLElement;
  private readonly go: HTMLButtonElement;
  private readonly said: HTMLElement;
  private readonly ways: NodeListOf<HTMLInputElement>;

  constructor(
    private readonly box: HTMLDialogElement,
    private readonly mac: () => boolean,
    private readonly act: EmailWays,
  ) {
    const find = <T extends HTMLElement>(s: string) => box.querySelector<T>(s)!;
    this.subject = find('.subject');
    this.body = find('.text');
    this.hints = find('.hints');
    this.over = find('.over');
    this.go = find('button.do');
    this.said = find('.told');
    find('.sendto').append(
      ...Object.entries(NAMES).map(([way, [chip]]) => {
        const radio = el('input', '', '') as HTMLInputElement;
        radio.type = 'radio';
        radio.name = 'email-way';
        radio.value = way;
        radio.onchange = () => {
          this.tell('');
          act.use(way as Way);
        };
        return el('label', '', '', radio, el('span', '', chip));
      }),
    );
    this.ways = box.querySelectorAll('.sendto input');
    this.subject.oninput = this.body.oninput = () => {
      this.tell('');
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => void this.flush(), PAUSE_MS);
    };
    // Enter goes on to the text
    this.subject.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      this.body.focus();
    };
    this.go.onclick = () => void this.send();
    find('.copy').onclick = () => void this.copy();
    find('.over button').onclick = () => void this.restart();
    find('.close').onclick = () => box.close();
    box.onclick = (e) => {
      if (e.target === box) box.close();
    };
    box.onclose = () => {
      void this.flush();
      this.dir = null;
    };
  }

  open(): void {
    const d = this.state?.draft;
    if (!d) return;
    this.dir = d.dir;
    this.fill(d);
    this.tell('');
    this.box.showModal();
    this.box.scrollTop = 0;
    this.show(this.state!);
    // the first thing to do is to read it
    this.go.focus({ preventScroll: true });
  }

  show(s: EmailState): void {
    this.state = s;
    if (this.dir === null) return;
    const d = s.draft;
    if (!d || d.dir !== this.dir) return this.box.close();
    // what is being typed is newer than what the app knows
    if (!d.edited && this.timer === undefined && !this.saving) this.fill(d);
    const hints = d.behind ? ['The summary has changed since you edited this email.'] : d.hints;
    if ([...this.hints.children].map((p) => p.textContent).join('\n') !== hints.join('\n')) this.hints.replaceChildren(...hints.map((h) => el('p', '', h)));
    this.over.hidden = !d.edited;
    for (const r of this.ways) r.checked = r.value === s.way;
    this.go.textContent = NAMES[s.way][1];
  }

  private fill(d: Draft): void {
    if (this.subject.value !== d.subject) this.subject.value = d.subject;
    if (this.body.value !== d.body) this.body.value = d.body;
  }

  private async flush(): Promise<void> {
    if (this.timer === undefined || this.dir === null) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.save({ subject: this.subject.value, body: this.body.value });
  }

  private async restart(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (await this.save(null)) this.tell('This is the draft from the summary again.');
  }

  private async save(typed: Parameters<EmailWays['save']>[1]): Promise<boolean> {
    this.saving++;
    try {
      await this.act.save(this.dir!, typed);
      return true;
    } catch {
      this.tell('Your changes could not be saved in the meeting’s folder. Copy the text to keep it.', true);
      return false;
    } finally {
      this.saving--;
    }
  }

  private async send(): Promise<void> {
    const dir = this.dir!;
    this.go.disabled = true;
    await this.flush();
    const how = await this.act.send(dir);
    this.go.disabled = false;
    this.tell(
      {
        whole: 'It is open in your email. Add the people there, and press Send.',
        paste: `This email is too long to hand over, so its text is copied. Paste it there with ${this.mac() ? '⌘V' : 'Ctrl+V'}, add the people, and press Send.`,
        failed: 'No email app opened. Choose Outlook or Gmail, or copy the text.',
      }[how],
      how === 'failed',
    );
  }

  private async copy(): Promise<void> {
    await this.flush();
    await this.act.copy(this.dir!);
    this.tell('The text is copied.');
  }

  private tell(what: string, wrong = false): void {
    this.said.textContent = what;
    this.said.classList.toggle('problem', wrong);
  }
}
