// Small drawings for the summary styles: a page in miniature for each, and a sign for each heading. Colours are in ui/style.css.

import type { Icon, Style } from '../minutes/styles';

const line = (x: number, y: number, w: number, cls = 'l') => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="4" rx="2"/>`;
const dot = (x: number, y: number, r: number, cls: string) => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
const card = (x: number, y: number, w: number, h: number, cls: string) => `<rect class="card" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>${dot(x + 8, y + 8, 3, cls)}${line(x + 5, y + h - 8, w - 14)}`;
const PAGES: Record<Style, string> = {
  general: `${line(14, 12, 40, 'h')}${line(14, 21, 68)}${line(14, 29, 56)}${dot(17, 42, 3, 'c1')}${line(25, 40, 46)}${dot(17, 51, 3, 'c2')}${line(25, 49, 34)}`,
  standup: ['c1', 'c2', 'c3'].map((c, i) => `${dot(20, 14 + i * 16, 6, c)}${line(32, 9 + i * 16, [38, 48, 30][i], 'h')}${line(32, 16 + i * 16, [50, 32, 44][i])}`).join(''),
  client: `${card(12, 9, 34, 42, 'c1')}${line(17, 24, 22)}${line(17, 33, 18)}${card(50, 9, 34, 19, 'c3')}${card(50, 32, 34, 19, 'c2')}`,
  interview: `<path class="card" d="M17 8h38a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H18l-6 4V13a5 5 0 0 1 5-5z"/>${line(18, 13.5, 32, 'c2')}<path class="card" d="M41 30h38a5 5 0 0 1 5 5v18l-6-4H41a5 5 0 0 1-5-5v-9a5 5 0 0 1 5-5z"/>${line(42, 35, 34, 'c1')}${line(42, 42, 24)}`,
  one: `${dot(41, 16, 8, 'c1')}${dot(55, 16, 8, 'c3')}${card(12, 31, 34, 20, 'c2')}${card(50, 31, 34, 20, 'c4')}`,
};
/** what a summary in this style looks like, in miniature */
export const page = (s: Style): SVGElement => svg('page', '0 0 96 60', PAGES[s]);

const SIGNS: Record<Icon, string> = {
  check: 'M4.5 10.5l3.6 3.6 7.4-8',
  hand: 'M7 5v10M13 5v10',
  star: 'M10 3.6l2 4.2 4.6.6-3.4 3.2.9 4.6-4.1-2.3-4.1 2.3.9-4.6L3.4 8.4 8 7.8z',
  alert: 'M10 4.2v7.2M10 15.4v.2',
  ask: 'M7 7.4a3 3 0 1 1 4.4 2.7c-.9.5-1.4 1-1.4 2M10 15.4v.2',
  case: 'M3.8 7.4h12.4v8H3.8zM7.6 7.2V5h4.8v2.2',
  gear: 'M4 6.4h7M15 6.4h1M4 13.6h1M9 13.6h7M11 6.4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 13.6a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  compass: 'M13.8 6.2l-2.2 5.4-5.4 2.2 2.2-5.4z',
  sun: 'M7 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M10 3.4v1M10 15.6v1M3.4 10h1M15.6 10h1M5.4 5.4l.6.6M14 14l.6.6M5.4 14.6l.6-.6M14 6l.6-.6',
  hill: 'M3.4 15l4.8-8.4 3 5 1.8-2.6L16.6 15z',
  talk: 'M4 5h12v8H9.4L6 15.8V13H4z',
  flag: 'M5.6 16.4V4h8.8l-2 3.4 2 3.4H5.6',
};
export const sign = (i: Icon | 'next'): SVGElement => svg('sign', '0 0 20 20', `<path d="${i === 'next' ? 'M4.5 10h10.6M10.8 5.6l4.4 4.4-4.4 4.4' : SIGNS[i]}"/>`);

function svg(cls: string, box: string, inside: string): SVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('viewBox', box);
  e.setAttribute('class', cls);
  e.ariaHidden = 'true';
  e.innerHTML = inside;
  return e;
}
