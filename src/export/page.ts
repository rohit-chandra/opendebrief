// The meeting as a page: printed to PDF, and shown as the preview before. How it looks is in ui/paper.css. Its classes only, no
// styles in here, because the window's security policy allows none.

import { NO_TASKS } from '../minutes/minutes';
import { percent } from '../talk';
import { fine, initials, type Hue, type Paper, type Step } from './paper';

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ink = (h: Hue) => (h === null ? 'nobody' : `ink${h}`);
/** in its own direction, so that Arabic and Hebrew start on the right */
const p = (cls: string, text: string, tag = 'p') => `<${tag} class="${cls}" dir="auto">${safe(text)}</${tag}>`;

function ribbon(of: Paper['ribbon']): string {
  const bars = of.map((b) => `<rect class="${ink(b.hue)}" x="${(b.from * 1000).toFixed(2)}" width="${Math.max(1.5, (b.to - b.from) * 1000).toFixed(2)}" height="10"/>`);
  return `<svg class="band" viewBox="0 0 1000 10" preserveAspectRatio="none" role="img" aria-label="Who spoke when">${bars.join('')}</svg>`;
}

/** the circle in front of a name */
const face = (name: string, hue: Hue) => `<i class="face" aria-hidden="true">${hue === null ? '' : safe(initials(name))}</i>`;
const part = (cls: string, title: string, inside: string) => `<section class="part ${cls}"><h2>${title}</h2>${inside}</section>`;

/** turns: only so many turns of the transcript, for a preview */
export function page(m: Paper, turns = Infinity): string {
  const out = [`<header>${p('facts', m.facts)}<h1 dir="auto">${safe(m.title)}</h1>`];
  if (m.ribbon.length) out.push(ribbon(m.ribbon));
  if (m.people.length) out.push(`<ul class="people">${m.people.map((x) => `<li class="${ink(x.hue)}">${face(x.name, x.hue)}<bdi>${safe(x.name)}</bdi> <span>${percent(x.share)}</span></li>`).join('')}</ul>`);
  out.push('</header>');
  const s = m.summary;
  if (s) {
    const list = (cls: string, items: readonly string[]) => `<ul class="${cls}">${items.map((d) => `<li dir="auto">${safe(d)}</li>`).join('')}</ul>`;
    out.push(part('', 'Key highlights', list('notes', s.points) + (s.you ? p('you', `“You” is ${s.you}.`) : '')));
    for (const n of s.notes) out.push(part('', n.title, list('notes', n.items)));
    const task = (t: { text: string; due: string | null }) => `<li><span dir="auto">${safe(t.text)}</span>${t.due ? ` <span class="due" dir="auto">${safe(t.due)}</span>` : ''}</li>`;
    const step = (x: Step) => `${x.title ? `<h4>${x.title}</h4>` : ''}${x.tasks ? `<ul class="todo">${x.items.map(task).join('')}</ul>` : list('notes', x.items.map((i) => i.text))}`;
    const people = s.people.map((o) => `<section class="person ${ink(o.hue)}"><h3>${face(o.name, o.hue)}<bdi>${safe(o.name)}</bdi></h3>${o.steps.map(step).join('')}</section>`);
    out.push(part('', s.byPerson ? 'Person by person' : 'Tasks', people.join('') || p('none', s.byPerson ? 'Nothing was reported in this meeting.' : NO_TASKS)));
    if (s.decisions.length) out.push(part('', 'Decisions', list('decisions', s.decisions)));
  }
  if (m.turns) {
    const said = m.turns.slice(0, turns).map((t) => `<section class="turn ${ink(t.hue)}">${t.said.map((l, i) => `<div>${i ? '' : p('', t.who, 'b')}<time>${l.at}</time>${p('', l.text)}</div>`).join('')}</section>`);
    out.push(part('talk', 'Transcript', said.join('') || p('none', 'Nothing was heard in this meeting.')));
  }
  out.push(p('fine', fine(m)));
  return out.join('');
}
