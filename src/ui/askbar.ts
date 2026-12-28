// The bar at the bottom of every page. It asks about what is on the screen, and the answer opens above it.

import type { Tier } from '../minutes/model';
import type { About, Answer as Asked } from '../main/find';
import type { SummaryState } from '../main/minutes';
import { el } from './el';
import { Answer } from './find';
import { icon } from './icons';

const HERE: Record<About, string> = { call: 'this call', meeting: 'this meeting', all: 'your meetings' };
/** to begin with, while nothing is typed */
const IDEAS: Record<About, string[]> = {
  call: ['What did I miss?', 'What was decided so far?', 'Who has something to do?'],
  meeting: ['What was decided?', 'Who has something to do?', 'What is still open?'],
  all: ['What do I have to do?', 'What was decided last week?', 'Who is waiting for something from me?'],
};

export class AskBar {
  private readonly field: HTMLInputElement;
  private readonly button: HTMLButtonElement;
  private readonly ideas: HTMLElement;
  private readonly answer: Answer;
  /** what the page is about */
  private here: About = 'all';
  /** the question goes to all meetings, though one is on the screen */
  private wide = false;
  private readonly only: HTMLButtonElement;

  constructor(
    box: HTMLElement,
    private readonly ways: { open(dir: string, at: number | 'summary' | null): void; ask(question: string, about: About): void; choose(): void; fetch(tier: Tier): void; close(): void },
  ) {
    this.field = box.querySelector('input')!;
    this.button = box.querySelector('form button')!;
    this.ideas = box.querySelector('.ideas')!;
    this.answer = new Answer(box.querySelector('.answer')!, {
      ...ways,
      ask: (question, about) => {
        this.wide = about === 'all' && this.here !== 'all';
        ways.ask(question, about);
        this.draw();
      },
      close: () => {
        ways.close();
        this.field.focus();
      },
    });
    this.only = el('button', 'only', 'All meetings', icon('cross')) as HTMLButtonElement;
    this.only.type = 'button';
    this.only.onclick = () => {
      this.wide = false;
      ways.close();
      this.draw();
      this.field.focus();
    };
    this.button.before(this.only);
    this.field.oninput = () => (this.button.disabled = !this.field.value.trim());
    this.field.onkeydown = (e) => {
      if (e.key !== 'Escape') return;
      ways.close();
      this.field.blur();
    };
    box.querySelector('form')!.onsubmit = (e) => {
      e.preventDefault();
      this.ask(this.field.value);
    };
    this.draw();
  }

  focus(): void {
    this.field.focus();
    this.field.select();
  }

  ask(question: string, about: About = this.about): void {
    if (!question.trim()) return;
    this.field.value = '';
    this.button.disabled = true;
    this.ways.ask(question, about);
  }

  /** here: what is on the page. fresh: it is another page, or another meeting, than before */
  show(here: About, fresh: boolean, asked: Asked | null, summary: SummaryState): void {
    if (fresh) this.wide = false;
    if (fresh || here !== this.here) {
      this.here = here;
      this.draw();
    }
    this.ideas.classList.toggle('off', !!asked);
    this.answer.show(asked, summary);
  }

  private get about(): About {
    return this.wide ? 'all' : this.here;
  }
  private draw(): void {
    const { about } = this;
    this.only.hidden = !this.wide;
    this.button.disabled = !this.field.value.trim();
    this.field.placeholder = this.field.ariaLabel = `Ask about ${HERE[about]}`;
    this.ideas.replaceChildren(
      ...IDEAS[about].map((q) => {
        const b = el('button', '', q);
        b.onclick = () => {
          this.ask(q);
          this.field.focus();
        };
        return b;
      }),
    );
  }
}
