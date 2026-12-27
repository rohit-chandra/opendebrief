// The list of past meetings: a heading for each day, and a button for each meeting.

import type { PastMeeting } from '../main/history';
import { icon } from './icons';
import { day, length, names, time } from './when';

const NOTHING = { some: '', none: 'Nothing was heard', missing: 'No transcript, only the sound' };

export class Past {
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly open: (dir: string) => void,
  ) {}

  show(meetings: readonly PastMeeting[]): void {
    // the day is part of it, because "Today" is over at midnight
    const key = JSON.stringify([new Date().toDateString(), meetings]);
    if (key === this.key) return;
    this.key = key;
    if (!meetings.length) return this.box.replaceChildren(make('div', 'blank', '', icon('wave'), make('h2', '', 'No meetings yet'), make('p', '', 'Each meeting you record appears here, with its summary and transcript.')));
    const days = Map.groupBy(meetings, (m) => day(m.startedAt));
    this.box.replaceChildren(...[...days].map(([name, list]) => make('section', '', '', make('h2', '', name), ...list.map((m) => this.row(m)))));
  }

  private row(m: PastMeeting): HTMLElement {
    const b = make(
      'button',
      'meeting',
      '',
      make('span', 'time', time(m.startedAt)),
      make('span', `about${m.title ? ' title' : m.text === 'some' ? '' : ' nothing'}`, m.title ?? (NOTHING[m.text] || m.about)),
      make('span', 'long', m.text === 'some' ? length(m.lengthMs) : ''),
      make('span', 'people', names(m.people) || (m.title ? NOTHING[m.text] : '')),
    );
    b.onclick = () => this.open(m.dir);
    return b;
  }
}

function make(tag: string, cls: string, content: string, ...children: Node[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = content;
  e.append(...children);
  return e;
}
