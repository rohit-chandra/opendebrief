// Who talked in a finished meeting, beside its summary: one ribbon for how the talking was shared, and below it a lane for each
// person that shows when they spoke. A press on a lane goes to that place in the transcript.

import { clock } from '../transcript';
import { percent, spoken, talkTime, type Talk } from '../talk';
import type { Line } from '../types';
import { el } from './el';

interface Ways {
  face(who: string): { text: string; me: boolean; hue: number };
  /** show this line of the transcript */
  source(line: number): void;
  /** correct the name that these lines have */
  name(lines: number[]): void;
}

const SVG = 'http://www.w3.org/2000/svg';
/** the narrowest mark in a lane, as a part of the meeting: a short "yes" in a long call can still be seen */
const LEAST = 0.003;
/** a part of the ribbon smaller than this has no room for initials */
const ROOM = 0.07;

export class TalkTime {
  private key = '';
  /** what the pointer is on: the time and the words, beside it */
  private readonly tip = el('div', 'tip', '');

  constructor(
    private readonly box: HTMLElement,
    private readonly ways: Ways,
  ) {
    this.tip.ariaHidden = 'true';
  }

  show(meeting: string, lines: readonly Line[]): void {
    const key = JSON.stringify([meeting, lines.map((l) => [l.track, l.speaker, l.voice, l.startMs, l.endMs])]);
    if (key === this.key) return;
    this.key = key;
    this.tip.hidden = true;
    const people = talkTime(lines);
    const end = Math.max(1, ...lines.map((l) => l.endMs));
    const ribbon = el('div', 'ribbon', '', ...people.filter((t) => t.ms).map((t) => this.part(t)));
    // the rows below say the same in words
    ribbon.ariaHidden = 'true';
    const ends = el('div', 'ends', '', el('span', '', clock(0)), el('span', '', clock(end)));
    ends.ariaHidden = 'true';
    const more = people.some((t) => t.who === 'Other side') ? [el('p', 'fine', '“Other side” is everyone who could be told apart neither by name nor by voice.')] : [];
    this.box.replaceChildren(el('h2', '', 'Who talked'), ribbon, ...people.map((t) => this.row(t, lines, end)), ends, ...more, this.tip);
  }

  private part(t: Talk): HTMLElement {
    const e = this.colored(el('span', 'part', t.share >= ROOM ? this.ways.face(t.who).text : ''), t);
    e.style.flexGrow = String(t.share);
    return e;
  }

  private row(t: Talk, lines: readonly Line[], end: number): HTMLElement {
    const face = el('span', 'face', this.ways.face(t.who).text);
    face.ariaHidden = 'true';
    const name = el('button', 'who', t.who);
    name.title = 'Correct this name';
    name.onclick = () => this.ways.name(t.spans.map((s) => s.line).sort((a, b) => a - b));
    return this.colored(el('section', 'talker', '', face, el('h3', '', '', name), el('span', 'long', spoken(t.ms)), el('strong', 'share', percent(t.share)), this.lane(t, lines, end)), t);
  }

  private lane(t: Talk, lines: readonly Line[], end: number): HTMLElement {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 1 1');
    svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', t.spans.map((s) => {
      const wide = Math.max(LEAST, (s.to - s.from) / end);
      return `M${Math.min(s.from / end, 1 - wide).toFixed(5)} 0h${wide.toFixed(5)}v1h${(-wide).toFixed(5)}z`;
    }).join(''));
    svg.append(path);
    const lane = el('div', 'lane', '', svg);
    // the transcript has the same for the keyboard and for screen readers
    lane.ariaHidden = 'true';
    const at = (e: MouseEvent) => {
      const r = lane.getBoundingClientRect();
      const ms = ((e.clientX - r.left) / r.width) * end;
      const away = (s: Talk['spans'][number]) => Math.max(s.from - ms, ms - s.to, 0);
      return t.spans.reduce((best, s) => (away(s) < away(best) ? s : best));
    };
    lane.onpointermove = (e) => {
      const s = at(e);
      this.tip.replaceChildren(el('b', '', clock(s.from)), el('span', '', lines[s.line].text));
      this.tip.hidden = false;
      const r = lane.getBoundingClientRect();
      // no wider than the lane: beside it can be the transcript
      this.tip.style.maxWidth = `${r.width}px`;
      const wide = this.tip.offsetWidth;
      this.tip.style.left = `${Math.max(r.left, Math.min(e.clientX - wide / 2, r.right - wide))}px`;
      this.tip.style.top = `${r.top - this.tip.offsetHeight - 8}px`;
    };
    lane.onpointerleave = () => {
      this.tip.hidden = true;
    };
    lane.onclick = (e) => {
      this.tip.hidden = true;
      this.ways.source(at(e).line);
    };
    return lane;
  }

  private colored(e: HTMLElement, t: Talk): HTMLElement {
    const f = this.ways.face(t.who);
    e.classList.toggle('me', f.me);
    e.dataset.hue = String(t.who === 'Other side' ? -1 : f.hue);
    return e;
  }
}
