// The meeting as a page: printed to PDF, and shown as the preview before. How it looks is in ui/paper.css. Its classes only, no
// styles in here, because the window's security policy allows none.

import { fine, type Hue, type Paper } from './paper';

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ink = (h: Hue) => (h === null ? 'nobody' : `ink${h}`);
/** in its own direction, so that Arabic and Hebrew start on the right */
const p = (cls: string, text: string, tag = 'p') => `<${tag} class="${cls}" dir="auto">${safe(text)}</${tag}>`;

function ribbon(of: Paper['ribbon']): string {
  const bars = of.map((b) => `<rect class="${ink(b.hue)}" x="${(b.from * 1000).toFixed(2)}" width="${Math.max(1.5, (b.to - b.from) * 1000).toFixed(2)}" height="10"/>`);
  return `<svg class="ribbon" viewBox="0 0 1000 10" preserveAspectRatio="none" role="img" aria-label="Who spoke when">${bars.join('')}</svg>`;
}

/** turns: only so many turns of the transcript, for a preview */
export function page(m: Paper, turns = Infinity): string {
  const out = [`<header><h1 dir="auto">${safe(m.title)}</h1>${p('facts', m.facts)}`];
  if (m.ribbon.length) out.push(ribbon(m.ribbon));
  if (m.people.length) out.push(`<ul class="people">${m.people.map((x) => `<li class="${ink(x.hue)}"><bdi>${safe(x.name)}</bdi></li>`).join('')}</ul>`);
  out.push('</header>');
  const s = m.summary;
  if (s) {
    out.push('<h2>Summary</h2>', p('gist', s.text));
    if (s.you) out.push(p('you', `“You” is ${s.you}.`));
    out.push('<h2>Tasks</h2>');
    if (!s.tasks.length) out.push(p('none', 'No tasks came up in this meeting.'));
    for (const o of s.tasks)
      out.push(`<section class="person ${ink(o.hue)}">${p('', o.owner, 'h3')}<ul>${o.tasks.map((t) => `<li dir="auto">${safe(t.text)}${t.due ? ` <span class="due">${safe(t.due)}</span>` : ''}</li>`).join('')}</ul></section>`);
    if (s.decisions.length) out.push('<h2>Decisions</h2>', `<ul class="decisions">${s.decisions.map((d) => `<li dir="auto">${safe(d)}</li>`).join('')}</ul>`);
  }
  if (m.turns) {
    out.push('<h2>Transcript</h2>');
    if (!m.turns.length) out.push(p('none', 'Nothing was heard in this meeting.'));
    for (const t of m.turns.slice(0, turns))
      out.push(`<section class="turn ${ink(t.hue)}">${t.said.map((l, i) => `<div><time>${l.at}</time>${i ? '' : p('', t.who, 'b')}${p('', l.text)}</div>`).join('')}</section>`);
  }
  out.push(p('fine', fine(m)));
  return out.join('');
}
