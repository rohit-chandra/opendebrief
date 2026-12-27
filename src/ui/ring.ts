// The time until a meeting, as a ring that closes over the last hour. The app's own mark is such a ring.

const NS = 'http://www.w3.org/2000/svg';
const HOUR = 3_600_000;
const ROUND = 2 * Math.PI * 21;

/** "12 min", "3 h", "Mon", or "now" once it has begun */
export function left(start: number, now = Date.now()): { big: string; small: string; part: number } {
  const ms = start - now;
  const min = Math.ceil(ms / 60_000);
  if (min <= 0) return { big: 'now', small: '', part: 1 };
  const part = Math.max(0.03, 1 - ms / HOUR);
  if (min < 60) return { big: String(min), small: 'min', part };
  const days = Math.round((new Date(start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (!days) return { big: String(Math.round(ms / HOUR)), small: 'h', part: 0 };
  return { big: new Date(start).toLocaleDateString('en-US', { weekday: 'short' }), small: '', part: 0 };
}
/** the same in words, for people who can't see the ring */
export function inWords(start: number, now = Date.now()): string {
  const { big, small } = left(start, now);
  return big === 'now' ? 'it has begun' : small ? `in ${big} ${small === 'h' ? (big === '1' ? 'hour' : 'hours') : big === '1' ? 'minute' : 'minutes'}` : `on ${new Date(start).toLocaleDateString('en-US', { weekday: 'long' })}`;
}

const part = (name: string, attrs: Record<string, string>, ...children: Node[]): SVGElement => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};
let made = 0;

export class Ring {
  readonly box = document.createElement('span');
  private readonly arc: SVGElement;
  private readonly big = document.createElement('b');
  private readonly small = document.createElement('i');

  constructor() {
    const id = `ring-${++made}`;
    this.arc = part('circle', { class: 'arc', cx: '24', cy: '24', r: '21', stroke: `url(#${id})`, 'stroke-dasharray': String(ROUND) });
    this.box.className = 'ring';
    this.box.ariaHidden = 'true';
    this.box.append(part('svg', { viewBox: '0 0 48 48' }, part('defs', {}, part('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '1' }, part('stop', { class: 'from', offset: '0' }), part('stop', { class: 'to', offset: '1' }))), part('circle', { class: 'track', cx: '24', cy: '24', r: '21' }), this.arc), this.big, this.small);
  }

  set(start: number): void {
    const l = left(start);
    this.big.textContent = l.big;
    this.small.textContent = l.small;
    this.box.classList.toggle('word', !l.small);
    this.arc.style.strokeDashoffset = String(ROUND * (1 - l.part));
    this.arc.style.opacity = l.part ? '1' : '0';
  }
}
