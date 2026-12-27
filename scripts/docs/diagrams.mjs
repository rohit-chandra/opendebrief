// Draws the diagrams and download buttons in README.md and docs/, as SVG files that move in the browser. Change a drawing at the
// end of this file, then run:
//   npm run docs:diagrams
// Boxes are placed on a plain grid: x, y and w are pixels of a picture that is 1000 wide. Text that doesn't fit its box is an error.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const APPLE = 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701';
const LINUX = 'M12.504 0c-.155 0-.315.008-.48.021-4.226.333-3.105 4.807-3.17 6.298-.076 1.092-.3 1.953-1.05 3.02-.885 1.051-2.127 2.75-2.716 4.521-.278.832-.41 1.684-.287 2.489a.424.424 0 00-.11.135c-.26.268-.45.6-.663.839-.199.199-.485.267-.797.4-.313.136-.658.269-.864.68-.09.189-.136.394-.132.602 0 .199.027.4.055.536.058.399.116.728.04.97-.249.68-.28 1.145-.106 1.484.174.334.535.47.94.601.81.2 1.91.135 2.774.6.926.466 1.866.67 2.616.47.526-.116.97-.464 1.208-.946.587-.003 1.23-.269 2.26-.334.699-.058 1.574.267 2.577.2.025.134.063.198.114.333l.003.003c.391.778 1.113 1.132 1.884 1.071.771-.06 1.592-.536 2.257-1.306.631-.765 1.683-1.084 2.378-1.503.348-.199.629-.469.649-.853.023-.4-.2-.811-.714-1.376v-.097l-.003-.003c-.17-.2-.25-.535-.338-.926-.085-.401-.182-.786-.492-1.046h-.003c-.059-.054-.123-.067-.188-.135a.357.357 0 00-.19-.064c.431-1.278.264-2.55-.173-3.694-.533-1.41-1.465-2.638-2.175-3.483-.796-1.005-1.576-1.957-1.56-3.368.026-2.152.236-6.133-3.544-6.139zm.529 3.405h.013c.213 0 .396.062.584.198.19.135.33.332.438.533.105.259.158.459.166.724 0-.02.006-.04.006-.06v.105a.086.086 0 01-.004-.021l-.004-.024a1.807 1.807 0 01-.15.706.953.953 0 01-.213.335.71.71 0 00-.088-.042c-.104-.045-.198-.064-.284-.133a1.312 1.312 0 00-.22-.066c.05-.06.146-.133.183-.198.053-.128.082-.264.088-.402v-.02a1.21 1.21 0 00-.061-.4c-.045-.134-.101-.2-.183-.333-.084-.066-.167-.132-.267-.132h-.016c-.093 0-.176.03-.262.132a.8.8 0 00-.205.334 1.18 1.18 0 00-.09.4v.019c.002.089.008.179.02.267-.193-.067-.438-.135-.607-.202a1.635 1.635 0 01-.018-.2v-.02a1.772 1.772 0 01.15-.768c.082-.22.232-.406.43-.533a.985.985 0 01.594-.2zm-2.962.059h.036c.142 0 .27.048.399.135.146.129.264.288.344.465.09.199.14.4.153.667v.004c.007.134.006.2-.002.266v.08c-.03.007-.056.018-.083.024-.152.055-.274.135-.393.2.012-.09.013-.18.003-.267v-.015c-.012-.133-.04-.2-.082-.333a.613.613 0 00-.166-.267.248.248 0 00-.183-.064h-.021c-.071.006-.13.04-.186.132a.552.552 0 00-.12.27.944.944 0 00-.023.33v.015c.012.135.037.2.08.334.046.134.098.2.166.268.01.009.02.018.034.024-.07.057-.117.07-.176.136a.304.304 0 01-.131.068 2.62 2.62 0 01-.275-.402 1.772 1.772 0 01-.155-.667 1.759 1.759 0 01.08-.668 1.43 1.43 0 01.283-.535c.128-.133.26-.2.418-.2zm1.37 1.706c.332 0 .733.065 1.216.399.293.2.523.269 1.052.468h.003c.255.136.405.266.478.399v-.131a.571.571 0 01.016.47c-.123.31-.516.643-1.063.842v.002c-.268.135-.501.333-.775.465-.276.135-.588.292-1.012.267a1.139 1.139 0 01-.448-.067 3.566 3.566 0 01-.322-.198c-.195-.135-.363-.332-.612-.465v-.005h-.005c-.4-.246-.616-.512-.686-.71-.07-.268-.005-.47.193-.6.224-.135.38-.271.483-.336.104-.074.143-.102.176-.131h.002v-.003c.169-.202.436-.47.839-.601.139-.036.294-.065.466-.065zm2.8 2.142c.358 1.417 1.196 3.475 1.735 4.473.286.534.855 1.659 1.102 3.024.156-.005.33.018.513.064.646-1.671-.546-3.467-1.089-3.966-.22-.2-.232-.335-.123-.335.59.534 1.365 1.572 1.646 2.757.13.535.16 1.104.021 1.67.067.028.135.06.205.067 1.032.534 1.413.938 1.23 1.537v-.043c-.06-.003-.12 0-.18 0h-.016c.151-.467-.182-.825-1.065-1.224-.915-.4-1.646-.336-1.77.465-.008.043-.013.066-.018.135-.068.023-.139.053-.209.064-.43.268-.662.669-.793 1.187-.13.533-.17 1.156-.205 1.869v.003c-.02.334-.17.838-.319 1.35-1.5 1.072-3.58 1.538-5.348.334a2.645 2.645 0 00-.402-.533 1.45 1.45 0 00-.275-.333c.182 0 .338-.03.465-.067a.615.615 0 00.314-.334c.108-.267 0-.697-.345-1.163-.345-.467-.931-.995-1.788-1.521-.63-.4-.986-.87-1.15-1.396-.165-.534-.143-1.085-.015-1.645.245-1.07.873-2.11 1.274-2.763.107-.065.037.135-.408.974-.396.751-1.14 2.497-.122 3.854a8.123 8.123 0 01.647-2.876c.564-1.278 1.743-3.504 1.836-5.268.048.036.217.135.289.202.218.133.38.333.59.465.21.201.477.335.876.335.039.003.075.006.11.006.412 0 .73-.134.997-.268.29-.134.52-.334.74-.4h.005c.467-.135.835-.402 1.044-.7zm2.185 8.958c.037.6.343 1.245.882 1.377.588.134 1.434-.333 1.791-.765l.211-.01c.315-.007.577.01.847.268l.003.003c.208.199.305.53.391.876.085.4.154.78.409 1.066.486.527.645.906.636 1.14l.003-.007v.018l-.003-.012c-.015.262-.185.396-.498.595-.63.401-1.746.712-2.457 1.57-.618.737-1.37 1.14-2.036 1.191-.664.053-1.237-.2-1.574-.898l-.005-.003c-.21-.4-.12-1.025.056-1.69.176-.668.428-1.344.463-1.897.037-.714.076-1.335.195-1.814.12-.465.308-.797.641-.984l.045-.022zm-10.814.049h.01c.053 0 .105.005.157.014.376.055.706.333 1.023.752l.91 1.664.003.003c.243.533.754 1.064 1.189 1.637.434.598.77 1.131.729 1.57v.006c-.057.744-.48 1.148-1.125 1.294-.645.135-1.52.002-2.395-.464-.968-.536-2.118-.469-2.857-.602-.369-.066-.61-.2-.723-.4-.11-.2-.113-.602.123-1.23v-.004l.002-.003c.117-.334.03-.752-.027-1.118-.055-.401-.083-.71.043-.94.16-.334.396-.4.69-.533.294-.135.64-.202.915-.47h.002v-.002c.256-.268.445-.601.668-.838.19-.201.38-.336.663-.336zm7.159-9.074c-.435.201-.945.535-1.488.535-.542 0-.97-.267-1.28-.466-.154-.134-.28-.268-.373-.335-.164-.134-.144-.333-.074-.333.109.016.129.134.199.2.096.066.215.2.36.333.292.2.68.467 1.167.467.485 0 1.053-.267 1.398-.466.195-.135.445-.334.648-.467.156-.136.149-.267.279-.267.128.016.034.134-.147.332a8.097 8.097 0 01-.69.468zm-1.082-1.583V5.64c-.006-.02.013-.042.029-.05.074-.043.18-.027.26.004.063 0 .16.067.15.135-.006.049-.085.066-.135.066-.055 0-.092-.043-.141-.068-.052-.018-.146-.008-.163-.065zm-.551 0c-.02.058-.113.049-.166.066-.047.025-.086.068-.14.068-.05 0-.13-.02-.136-.068-.01-.066.088-.133.15-.133.08-.031.184-.047.259-.005.019.009.036.03.03.05v.02h.003z';
const WINDOWS = 'M1 3.6 10.6 2.3v9.2H1zM11.8 2.1 23 .6v10.9H11.8zM1 12.6h9.6v9.2L1 20.5zM11.8 12.6H23v10.9L11.8 22z';

/** the colours of ui/colors.css: teal is you, violet is the call, and indigo is the app */
const TONE = { me: ['#38e8d4', '#36b5ff'], them: ['#7f8bff', '#b86bff'], app: ['#8b8cff', '#a99bff'], calm: ['#8d95b8', '#aab1cf'], stop: ['#ff6078', '#ff8a6b'] };
const FONT = `font-family="'Schibsted Grotesk','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif"`;

/** line icons on a 24 x 24 grid */
const ICON = {
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.3a8 8 0 0 1 0 11.4',
  window: 'M3.5 5.5h17v13h-17zM3.5 9.5h17M6.3 7.5h.01M8.8 7.5h.01',
  text: 'M4 6.5h16M4 11h11M4 15.5h14M4 20h7',
  wave: 'M3 12h.01M6.5 9v6M10 5.5v13M13.5 8v8M17 10v4M20.5 12h.01',
  people: 'M9 11.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3 19.5a6 6 0 0 1 12 0M16 5.2a3.2 3.2 0 0 1 0 5.8M18 14.6a6 6 0 0 1 3 4.9',
  name: 'M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20a7 7 0 0 1 14 0',
  lines: 'M4.5 6.5h.01M8.5 6.5h11M4.5 12h.01M8.5 12h11M4.5 17.5h.01M8.5 17.5h7',
  folder: 'M3.5 18.5v-12h6l2 2.5h9v9.5z',
  dots: 'M5.5 12h.01M12 12h.01M18.5 12h.01M2.8 7.5h18.4v9H2.8z',
  chip: 'M7 7h10v10H7zM10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5',
  restart: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5v4h-4',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  box: 'M4 8l8-4.5L20 8v8.5l-8 4-8-4zM4 8l8 4.2L20 8M12 12.2v8.3',
  down: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  branch: 'M7 8.5v7M7 8.5a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM7 20.1a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM17 11.1a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM17 11.1c0 4-6 2.4-9.2 5',
  echo: 'M4 9.5v5h3L11 18V6L7 9.5zM15 9.5l5 5M20 9.5l-5 5',
  find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20.5 20.5',
  ask: 'M4 5.5h16v11h-8.5L7 20.5v-4H4zM8 9.5h8M8 12.7h5',
  bolt: 'M13 3 5.5 13.5H11L10 21l7.5-10.5H12z',
};

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** a safe guess at the width of text, for fonts a little wider than ours */
function fits(text, size, room, where) {
  const wide = [...text].reduce((n, c) => n + (/[ilj.,:'|]/.test(c) ? 0.3 : /[mwMW]/.test(c) ? 0.88 : /[A-Z]/.test(c) ? 0.68 : 0.55), 0) * size;
  if (wide > room) throw new Error(`"${text}" needs ${Math.round(wide)} px in ${where}, which has ${Math.round(room)}`);
}

const HEIGHT = 74;
const node = (x, y, w, icon, title, sub, tone) => ({ x, y, w, h: HEIGHT, icon, title, sub, tone });

function card({ x, y, w, h, icon, title, sub, tone }) {
  fits(title, 16, w - 74, title);
  if (sub) fits(sub, 12.5, w - 74, title);
  return `<g>
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="#171c35"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="url(#${tone})" fill-opacity=".09"/>
<rect x="${x + 0.75}" y="${y + 0.75}" width="${w - 1.5}" height="${h - 1.5}" rx="17.25" fill="none" stroke="url(#${tone})" stroke-opacity=".5" stroke-width="1.5"/>
<rect x="${x + 14}" y="${y + h / 2 - 20}" width="40" height="40" rx="12" fill="url(#${tone})"/>
<path transform="translate(${x + 22} ${y + h / 2 - 12})" d="${ICON[icon]}" fill="none" stroke="#0d1020" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
<text x="${x + 66}" y="${y + h / 2 + (sub ? -3 : 5.5)}" font-size="16" font-weight="650" fill="#eef0fa">${xml(title)}</text>
${sub ? `<text x="${x + 66}" y="${y + h / 2 + 16}" font-size="12.5" fill="#aab1cf">${xml(sub)}</text>` : ''}
</g>`;
}

/** a taller box for a service. uses: what does its work, as [kind, name, detail], where kind is 'AI model' or 'Built with' */
const service = (x, y, w, icon, title, sub, tone, uses = []) => ({ x, y, w, h: HEIGHT + uses.length * 56, icon, title, sub, tone, uses });
function serviceCard(s) {
  const { x, y, w, h, icon, title, sub, tone, uses } = s;
  const frame = card({ ...s, title: '', sub: '', h }).replace(/<rect [^>]*width="40"[\s\S]*$/, '');
  fits(title, 16, w - 74, title);
  fits(sub, 12.5, w - 74, title);
  const rows = uses.map(([kind, name, detail], i) => {
    const top = y + HEIGHT - 4 + i * 56;
    const tag = kind.length * 6.4 + 14;
    fits(name, 13, w - 52 - tag, title);
    fits(detail, 11.5, w - 52, title);
    const ai = kind === 'AI model';
    return `<rect x="${x + 14}" y="${top}" width="${w - 28}" height="48" rx="12" fill="#0d1020" fill-opacity=".75"/>
<text x="${x + 26}" y="${top + 20}" font-size="13" font-weight="650" fill="#eef0fa">${xml(name)}</text>
<text x="${x + 26}" y="${top + 37}" font-size="11.5" fill="#aab1cf">${xml(detail)}</text>
<rect x="${x + w - 22 - tag}" y="${top + 7}" width="${tag}" height="18" rx="9" fill="${ai ? `url(#${tone})` : '#2a3154'}"/><text x="${x + w - 22 - tag / 2}" y="${top + 19.8}" font-size="10.5" font-weight="650" text-anchor="middle" fill="${ai ? '#0d1020' : '#cfd4ea'}">${kind}</text>`;
  });
  return `${frame}<rect x="${x + 14}" y="${y + 15}" width="40" height="40" rx="12" fill="url(#${tone})"/>
<path transform="translate(${x + 22} ${y + 23})" d="${ICON[icon]}" fill="none" stroke="#0d1020" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
<text x="${x + 66}" y="${y + 32}" font-size="16" font-weight="650" fill="#eef0fa">${xml(title)}</text>
<text x="${x + 66}" y="${y + 51}" font-size="12.5" fill="#aab1cf">${xml(sub)}</text>
${rows.join('\n')}
</g>`;
}

const SIDE = { right: [1, 0], left: [-1, 0], top: [0, -1], bottom: [0, 1] };
/** the middle of a box's side; `by` moves it along that side */
const port = (n, side, by = 0) => {
  const [dx, dy] = SIDE[side];
  return [n.x + n.w / 2 + (dx * n.w) / 2 + (dy ? by : 0), n.y + n.h / 2 + (dy * n.h) / 2 + (dx ? by : 0)];
};
let edges = 0;
/** a line from one box to another that dots travel along. o: from and to (sides), a and b (moved along them), label, at (0 to 1) */
function flow(from, to, tone, o = {}) {
  const s1 = o.from ?? 'right';
  const s2 = o.to ?? 'left';
  const [x1, y1] = port(from, s1, o.a);
  const [x2, y2] = port(to, s2, o.b);
  const reach = Math.max(28, Math.hypot(x2 - x1, y2 - y1) * 0.42);
  const c1 = [x1 + SIDE[s1][0] * reach, y1 + SIDE[s1][1] * reach];
  const c2 = [x2 + SIDE[s2][0] * reach, y2 + SIDE[s2][1] * reach];
  const d = `M${[x1, y1]}C${c1} ${c2} ${[x2, y2]}`;
  const t = o.at ?? 0.5;
  const along = (i) => (1 - t) ** 3 * [x1, y1][i] + 3 * (1 - t) ** 2 * t * c1[i] + 3 * (1 - t) * t * t * c2[i] + t ** 3 * [x2, y2][i];
  let label = '';
  if (o.label) {
    const w = o.label.length * 6.5 + 18;
    label = `<rect x="${(along(0) - w / 2).toFixed(1)}" y="${(along(1) - 11).toFixed(1)}" width="${w}" height="22" rx="11" fill="#0d1020" stroke="${TONE[tone][0]}" stroke-opacity=".35"/><text x="${along(0).toFixed(1)}" y="${(along(1) + 4).toFixed(1)}" font-size="11.5" text-anchor="middle" fill="#cfd4ea">${xml(o.label)}</text>`;
  }
  const delay = ((edges++ * 0.37) % 1.8).toFixed(2);
  return {
    line: `<path d="${d}" fill="none" stroke="${TONE[tone][0]}" stroke-opacity=".32" stroke-width="2"/><path class="flow" style="animation-delay:-${delay}s" d="${d}" fill="none" stroke="${TONE[tone][0]}" stroke-width="5" stroke-linecap="round"/><circle cx="${x2}" cy="${y2}" r="4.5" fill="${TONE[tone][0]}"/>`,
    label,
  };
}

/** a frame around boxes that belong together */
const group = (x, y, w, h, name) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="26" fill="#ffffff" fill-opacity=".025" stroke="#ffffff" stroke-opacity=".12" stroke-dasharray="3 6" stroke-linecap="round"/>${label(x + 24, y + 28, name)}`;
const label = (x, y, text) => `<text x="${x}" y="${y}" font-size="13" font-weight="600" fill="#8f97b8">${xml(text)}</text>`;

function picture(height, title, { back = '', flows = [], cards = [], front = '' }) {
  const fades = Object.entries(TONE).map(([k, [a, b]]) => `<linearGradient id="${k}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${height}" width="1000" height="${height}" role="img" aria-label="${xml(title)}" ${FONT}>
<title>${xml(title)}</title>
<style>.flow{stroke-dasharray:0 44;animation:flow 1.8s linear infinite}@keyframes flow{to{stroke-dashoffset:-44}}@media(prefers-reduced-motion:reduce){.flow{animation:none;opacity:0}}</style>
<defs>${fades.join('')}
<radialGradient id="g1" cx="0" cy="0" r="1" gradientTransform="translate(40 ${height}) scale(520 ${height * 0.9})" gradientUnits="userSpaceOnUse"><stop stop-color="#38e8d4" stop-opacity=".17"/><stop offset="1" stop-color="#38e8d4" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0" cy="0" r="1" gradientTransform="translate(960 0) scale(560 ${height})" gradientUnits="userSpaceOnUse"><stop stop-color="#b05cff" stop-opacity=".2"/><stop offset="1" stop-color="#b05cff" stop-opacity="0"/></radialGradient></defs>
<rect width="1000" height="${height}" rx="28" fill="#0d1020"/><rect width="1000" height="${height}" rx="28" fill="url(#g1)"/><rect width="1000" height="${height}" rx="28" fill="url(#g2)"/>
${back}
${flows.map((f) => f.line).join('\n')}
${cards.map((c) => (c.uses ? serviceCard(c) : card(c))).join('\n')}
${flows.map((f) => f.label).join('')}
${front}
</svg>
`;
}

/** a download button; `soon` greys it out until there is something to download */
function button(system, detail, logo, tone, soon) {
  const ink = soon ? '#aab1cf' : '#0d1020';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264 72" width="264" height="72" role="img" aria-label="${soon ? `${system}: coming soon` : `Download for ${system}`}" ${FONT}>
<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${TONE[tone][0]}"/><stop offset="1" stop-color="${TONE[tone][1]}"/></linearGradient></defs>
<rect x="1" y="1" width="262" height="70" rx="20" fill="${soon ? '#171c35' : 'url(#b)'}"${soon ? ' stroke="#3a4266" stroke-width="1.5"' : ''}/>
<path transform="translate(22 21) scale(1.25)" d="${logo}" fill="${ink}"/>
<text x="68" y="33" font-size="18" font-weight="700" fill="${ink}">${system}</text>
<text x="68" y="52" font-size="12.5" font-weight="500" fill="${ink}" fill-opacity=".78">${soon ? 'Coming soon' : detail}</text>
${soon ? '' : `<path transform="translate(222 24)" d="${ICON.down}" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`}
</svg>
`;
}

/* ---------- the drawings ---------- */

function howItWorks() {
  const mic = node(36, 70, 214, 'mic', 'Your microphone', 'What you say', 'me');
  const sound = node(36, 184, 214, 'sound', 'Call sound', 'What they say', 'them');
  const win = node(36, 298, 214, 'window', 'Call window', 'Who is marked', 'app');
  const text = node(322, 70, 214, 'text', 'Speech to text', 'Nemotron or X-ASR', 'me');
  const voices = node(322, 184, 214, 'people', 'Voices apart', 'Nemotron Diarization', 'them');
  const names = node(322, 298, 214, 'name', 'Speaker names', 'Read, not guessed', 'app');
  const lines = node(608, 184, 160, 'lines', 'Lines', 'With names', 'app');
  const live = node(806, 48, 164, 'wave', 'Live view', 'As you talk', 'me');
  const files = node(806, 142, 164, 'folder', 'Folder', 'Text, sound', 'them');
  const minutes = node(806, 236, 164, 'check', 'Tasks', 'After a call', 'me');
  const ask = node(806, 330, 164, 'ask', 'Answers', 'On old calls', 'them');
  return picture(420, 'Your microphone, the call sound and the call window become lines with names, in the live view and in a folder. After the call they become a summary with tasks, and answers to your questions', {
    back: label(36, 42, 'Everything here runs on your computer'),
    flows: [flow(mic, text, 'me', { b: -12 }), flow(sound, text, 'them', { a: -12, b: 14 }), flow(sound, voices, 'them', { a: 8, b: 8 }), flow(win, names, 'app'), flow(text, lines, 'me', { b: -18 }), flow(voices, lines, 'them'), flow(names, lines, 'app', { b: 18 }), flow(lines, live, 'app', { a: -24 }), flow(lines, files, 'app', { a: -8 }), flow(lines, minutes, 'app', { a: 8 }), flow(lines, ask, 'app', { a: 24 })],
    cards: [mic, sound, win, text, voices, names, lines, live, files, minutes, ask],
  });
}

function services() {
  const [left, mid, right, w] = [30, 350, 670, 300];
  const mic = node(left, 56, w, 'mic', 'Your microphone', 'What you say', 'me');
  const sound = node(mid, 56, w, 'sound', 'Call sound', 'What everyone else says', 'them');
  const win = node(right, 56, w, 'window', 'Call window', 'Teams, Zoom or Google Meet', 'app');
  const calls = node(right, 210, w, 'bolt', 'Call detector', 'Starts and stops the recording', 'app');
  const echo = service(left, 196, 250, 'echo', 'Echo removal', 'Leaves only your voice', 'me', [['Built with', 'WebRTC AEC3', 'As in web browsers']]);
  const speech = service(left, 392, w, 'text', 'Speech to text', 'Writes the words while you talk', 'me', [
    ['AI model', 'Nemotron Streaming', 'English, best: 464 MB'],
    ['AI model', 'X-ASR', 'English, light: 134 MB'],
    ['AI model', 'Nemotron 3.5 ASR', 'Other languages: 475 MB'],
    ['AI model', 'Silero VAD', 'Finds the pauses, 0.6 MB'],
  ]);
  const voices = service(mid, 392, w, 'people', 'Voice separation', 'Tells up to 8 voices apart', 'them', [
    ['AI model', 'Nemotron 3 Diarization', 'NVIDIA, 68 MB'],
  ]);
  const names = service(right, 392, w, 'name', 'Name reader', 'Who is talking, and the title', 'app', [['Built with', 'System accessibility', 'UI Automation, AX or AT-SPI']]);
  const builder = node(220, 768, 560, 'lines', 'Transcript builder', 'Joins the words, voices and names, with a line for each speaker', 'app');
  const live = node(left, 912, w, 'wave', 'Live transcript', 'Lines appear as people talk', 'me');
  const files = node(mid, 912, w, 'folder', 'Meeting folder', 'Text and sound, on your disk', 'them');
  const past = node(right, 912, w, 'restart', 'Past meetings', 'Find, read or export one', 'app');
  const summary = service(mid, 1074, w, 'bolt', 'Summary writer', 'Runs the one model you choose', 'them', [
    ['AI model', 'Qwen3.5 2B', 'Low: Alibaba, 1.3 GB'],
    ['AI model', 'Gemma 4 E2B', 'Medium: Google, 3.3 GB'],
    ['AI model', 'Gemma 4 E4B', 'High: Google, 5.2 GB'],
  ]);
  const ask = service(left, 1074, w, 'ask', 'Search and questions', 'Across all past meetings', 'me', [
    ['Built with', 'Word search', 'Finds lines while you type'],
    ['AI model', 'Your summary model', 'Answers, with quotes'],
  ]);
  const again = service(right, 1074, w, 'sound', 'Listen again', 'Hear a line, fix a name', 'app', [['Built with', 'The app’s player', 'Ogg Opus, AAC']]);
  const minutes = node(right, 1244, w, 'check', 'Summary and tasks', 'For each person, with the source', 'me');
  const review = service(right, 1400, w, 'check', 'Ticket review', 'You approve each one', 'app', [['Built with', 'The app’s window', 'Title, person and day']]);
  const connect = service(mid, 1400, w, 'branch', 'Jira connection', 'Sends what you approved', 'them', [['Built with', 'OAuth 2.1 and MCP', 'Company single sign-on']]);
  const jira = node(left, 1428, 250, 'box', 'Your company’s Jira', 'On Atlassian’s cloud', 'calm');
  const calendar = node(left, 1614, 250, 'box', 'Your calendar', 'Microsoft 365 or Google', 'calm');
  const reader = service(mid, 1586, w, 'window', 'Calendar reader', 'Titles, times and guests', 'them', [['Built with', 'OAuth 2.0, or iCal', 'Company single sign-on']]);
  const brief = service(right, 1586, w, 'people', 'Brief', 'Who, last time, open tasks', 'app', [['Built with', 'Your past meetings', 'Rules, no AI model']]);
  const lookup = service(left, 1792, w, 'ask', 'Meeting lookup', 'Only reads, and only while it is on', 'me', [['Built with', 'MCP', 'What assistants speak']]);
  const assistant = node(mid, 1820, w, 'bolt', 'Your AI assistant', 'OpenCode, Claude, Codex and more', 'calm');
  const down = { from: 'bottom', to: 'top' };
  return picture(1948, 'The services of OpenDebrief and the models they use, from the call to the saved transcript, the summary and the tasks, the answers to questions, listening to a line again, Jira tickets, the brief before the next meeting, and AI assistants', {
    back: [[36, 'What it hears and sees'], [372, 'On your computer'], [892, 'What you get'], [1054, 'After the call'], [1380, 'Leaves your computer, if you connect Jira'], [1566, 'Before a call, from your calendar'], [1772, 'Read by an AI assistant, if you turn it on']].map(([y, t]) => label(left, y, t)).join(''),
    flows: [
      flow(mic, echo, 'me', { ...down, a: -25 }),
      flow(sound, echo, 'them', { ...down, a: -110, b: 75 }),
      flow(echo, speech, 'me', { ...down, a: 25 }),
      flow(sound, speech, 'them', { ...down, a: -50, b: 125, label: 'the call', at: 0.5 }),
      flow(sound, voices, 'them', { ...down, a: 20, b: 20, label: 'the call' }),
      flow(win, calls, 'app', down),
      flow(calls, names, 'app', { ...down, label: 'during a call' }),
      flow(speech, builder, 'me', { ...down, b: -190, label: 'words' }),
      flow(voices, builder, 'them', { ...down, label: 'voices' }),
      flow(names, builder, 'app', { ...down, b: 190, label: 'names' }),
      flow(builder, live, 'me', { ...down, a: -190 }),
      flow(builder, files, 'them', down),
      flow(files, past, 'app'),
      flow(files, summary, 'them', { ...down, label: 'the lines' }),
      flow(files, ask, 'me', { ...down, a: -90, b: 40, label: 'every meeting' }),
      flow(past, again, 'app', { ...down, label: 'one meeting' }),
      flow(again, summary, 'app', { from: 'left', to: 'right', b: -56 }),
      flow(summary, minutes, 'me', { a: 86 }),
      flow(minutes, review, 'app', { ...down, label: 'the tasks' }),
      flow(review, connect, 'app', { from: 'left', to: 'right' }),
      flow(connect, jira, 'them', { from: 'left', to: 'right' }),
      flow(ask, lookup, 'me', { ...down, a: 125, b: 125 }),
      flow(lookup, assistant, 'me'),
      flow(calendar, reader, 'them'),
      flow(reader, brief, 'app'),
    ],
    cards: [mic, sound, win, calls, echo, speech, voices, names, builder, live, files, past, ask, summary, again, minutes, review, connect, jira, calendar, reader, brief, lookup, assistant],
  });
}

/** what has to be true for a recording to start and to stop */
function callSigns() {
  const [a, b, c] = [30, 370, 710];
  const mic = node(a, 66, 250, 'mic', 'Microphone in use', 'By the call app', 'me');
  const leave = node(a, 158, 250, 'window', 'A call in the window', 'It can be left', 'app');
  const both = node(b, 112, 250, 'check', 'You are in a call', 'Both signs are there', 'app');
  const start = node(c, 112, 260, 'wave', 'Recording starts', 'And the dots say so', 'me');
  const free = node(a, 296, 250, 'mic', 'Microphone let go', 'Mute is not enough', 'me');
  const gone = node(a, 388, 250, 'window', 'Call gone or quiet', 'A minimised call goes on', 'app');
  const over = node(b, 342, 250, 'check', 'The call is over', 'For 5 seconds or more', 'them');
  const stop = node(c, 342, 260, 'folder', 'Recording stops', 'Then come text and tasks', 'them');
  return picture(494, 'A recording starts when a call app has the microphone and its window shows a call that can be left. It stops when the app has let go of the microphone and the call is gone from the window or quiet', {
    back: label(a, 42, 'When you join') + label(a, 272, 'When the call ends'),
    flows: [flow(mic, both, 'me', { b: -14 }), flow(leave, both, 'app', { b: 14 }), flow(both, start, 'me'), flow(free, over, 'me', { b: -14 }), flow(gone, over, 'app', { b: 14 }), flow(over, stop, 'them')],
    cards: [mic, leave, both, start, free, gone, over, stop],
  });
}

/** four steps, each with three boxes under it */
function journey(title, steps) {
  const cards = [];
  const flows = [];
  let back = '';
  steps.forEach(([n, name, tone, rows], i) => {
    const x = 30 + i * 241;
    back += `<circle cx="${x + 15}" cy="46" r="15" fill="url(#${tone})"/><text x="${x + 15}" y="51.5" font-size="15" font-weight="700" text-anchor="middle" fill="#0d1020">${n}</text><text x="${x + 40}" y="52" font-size="17" font-weight="650" fill="#eef0fa">${name}</text>`;
    // the steps follow each other; the boxes in one row have nothing to do with each other
    if (i < 3) flows.push(flow({ x, y: 46, w: 56 + name.length * 9.6, h: 0 }, { x: x + 236, y: 46, w: 0, h: 0 }, tone));
    rows.forEach(([icon, t, s], j) => cards.push(node(x, 84 + j * 92, 217, icon, t, s, tone)));
  });
  return picture(364, title, { back, flows, cards });
}

const lineJourney = () =>
  journey('A line goes through four steps: hear, understand, match, then show and save', [
    ['1', 'Hear', 'me', [['mic', 'Two tracks', 'You, and the call'], ['echo', 'Echo removal', 'On your track'], ['window', 'Call window', 'Every 0.4 s']]],
    ['2', 'Understand', 'them', [['wave', 'Pauses', 'Silero VAD'], ['text', 'Words', 'Nemotron or X-ASR'], ['people', 'Voices', 'Nemotron 3']]],
    ['3', 'Match', 'app', [['name', 'Name first', 'From the window'], ['people', 'Then voice', 'Speaker 1, 2, 3'], ['lines', 'Cut lines', 'At a new speaker']]],
    ['4', 'Show and save', 'me', [['bolt', 'Grey text', 'Still changing'], ['check', 'White text', 'Final, with a name'], ['folder', 'Files', 'After every line']]],
  ]);

const summarySteps = () =>
  journey('A transcript becomes tasks in four steps: split, ask, check, then write', [
    ['1', 'Split', 'app', [['lines', 'Transcript', 'Every line'], ['box', 'Parts', 'About 10 minutes'], ['restart', 'Overlap', 'Three shared lines']]],
    ['2', 'Ask', 'them', [['people', 'Tasks', 'Asked for twice'], ['bolt', 'Decisions, notes', 'Each of your notes'], ['lines', 'Style', 'What it adds']]],
    ['3', 'Check', 'app', [['text', 'Source line', 'Must be real'], ['name', 'Owner, date', 'As they were said'], ['check', 'Really a task?', 'One at a time']]],
    ['4', 'Write', 'me', [['text', 'Summary', 'Of the whole call'], ['name', 'Tasks', 'For each person'], ['folder', 'Files', 'minutes.md, .json']]],
  ]);

const nothingMissed = () =>
  journey('Four steps: start, call, stop, rest. The sound is recorded from the first second, and the text follows to the last word', [
    ['1', 'Start', 'me', [['mic', 'Sound', 'Recorded at once'], ['box', 'Models', 'Load beside it'], ['restart', 'Early words', 'Wait their turn']]],
    ['2', 'Call', 'them', [['text', 'Text', 'As fast as it can'], ['bolt', 'Behind?', 'The window says so'], ['folder', 'Files', 'After every line']]],
    ['3', 'Stop', 'app', [['sound', 'Sound', 'Saved in full'], ['text', 'Text goes on', 'To the last word'], ['mic', 'Next call', 'Can start already']]],
    ['4', 'Rest', 'me', [['lines', 'Summary', 'Once text is done'], ['people', 'Models stay', '5 minutes more'], ['check', 'Memory', '1.1 GB given back']]],
  ]);

const fileSteps = () =>
  journey('A file becomes a meeting in four steps: choose it, read its sound, write it down, then keep both texts', [
    ['1', 'Choose', 'app', [['down', 'Drop a file', 'Sound or video'], ['restart', 'Or redo one', 'A saved meeting'], ['name', 'Title and day', 'From the file']]],
    ['2', 'Read', 'me', [['window', 'Hidden page', 'Reads this file only'], ['wave', 'One clock', 'Holes are silence'], ['bolt', 'Never ahead', '10 s at most']]],
    ['3', 'Write down', 'them', [['text', 'Words, voices', 'As in a call'], ['mic', 'A call begins?', 'The file waits'], ['people', 'Old names', 'Stay on lines']]],
    ['4', 'Keep', 'me', [['folder', 'A meeting', 'Like the others'], ['restart', 'Text before', 'In earlier/1'], ['check', 'Summary', 'And the tasks']]],
  ]);

const jiraSteps = () =>
  journey('Tasks become Jira tickets in four steps: sign in once, review, create, then keep', [
    ['1', 'Sign in once', 'app', [['window', 'Your browser', 'Atlassian’s page'], ['people', 'Your company', 'Single sign-on'], ['check', 'You allow it', 'For your site']]],
    ['2', 'Review', 'me', [['lines', 'Tick or untick', 'Each task'], ['name', 'Person', 'Exact names only'], ['text', 'Title and day', 'Change anything']]],
    ['3', 'Create', 'them', [['branch', 'One by one', 'Never twice'], ['text', 'With the words', 'Or without them'], ['restart', 'Refused?', 'You see why']]],
    ['4', 'Keep', 'me', [['check', 'Ticket number', 'Beside the task'], ['folder', 'tickets.json', 'In the folder'], ['window', 'One click', 'Opens it in Jira']]],
  ]);

const emailSteps = () =>
  journey('A follow-up email in four steps: turn it on, a draft after each call, you check it, and you send it from your own email', [
    ['1', 'Turn on', 'app', [['check', 'One switch', 'Off until you do'], ['lines', 'Every summary', 'Old ones too'], ['window', 'No sign-in', 'Nothing to connect']]],
    ['2', 'Draft', 'them', [['text', 'Summary', 'And decisions'], ['people', 'Tasks', 'Under each name'], ['name', 'Your name', 'Instead of “You”']]],
    ['3', 'Check', 'me', [['text', 'Change it', 'Click and type'], ['bolt', 'Hints', 'If a name is missing'], ['folder', 'email.json', 'Keeps your changes']]],
    ['4', 'Send', 'app', [['window', 'Your own email', 'App or browser'], ['people', 'Add people', 'You choose who'], ['check', 'Press Send', 'Only you can']]],
  ]);

const briefSteps = () =>
  journey('A calendar becomes a brief in four steps: connect once, match, look up, then show', [
    ['1', 'Connect once', 'app', [['window', 'Your browser', 'Microsoft’s page'], ['people', 'Your company', 'Single sign-on'], ['branch', 'Or a link', 'Google, Outlook']]],
    ['2', 'Match', 'them', [['text', 'Same title', 'Sprint 8, Sprint 9'], ['people', 'Same people', 'At least half'], ['name', 'Never guessed', 'Full names only']]],
    ['3', 'Look up', 'me', [['restart', 'Last time', 'Summary, decisions'], ['check', 'Open tasks', 'From 45 days'], ['folder', 'On your disk', 'Nothing is sent']]],
    ['4', 'Show', 'app', [['window', 'Main window', 'The next meeting'], ['bolt', 'A small card', '5 minutes before'], ['check', 'Tick a task', 'It stays done']]],
  ]);

const askSteps = () =>
  journey('A question is answered in four steps: ask, find, answer, then check', [
    ['1', 'Ask', 'app', [['ask', 'Your question', 'In your own words'], ['text', 'Other words', 'Pricing: dollars'], ['restart', 'Time and kind', 'Last week, tasks']]],
    ['2', 'Find', 'me', [['find', 'Every meeting', 'Line by line'], ['bolt', 'Rare words', 'They count most'], ['lines', 'Best passages', 'With lines around']]],
    ['3', 'Answer', 'them', [['chip', 'Summary model', 'On your computer'], ['text', 'Short answer', 'As it is written'], ['lines', 'Line numbers', 'For each sentence']]],
    ['4', 'Check', 'me', [['check', 'Same words?', 'Line and answer'], ['people', 'Quotes', 'Who, and when'], ['window', 'One press', 'Opens that line']]],
  ]);

function echo() {
  const mic = node(40, 56, 230, 'mic', 'Microphone', 'You, and some echo', 'me');
  const sound = node(40, 186, 230, 'sound', 'Computer sound', 'The call', 'them');
  const aec = node(385, 56, 230, 'echo', 'Echo removal', 'Takes the call out', 'me');
  const you = node(730, 56, 230, 'name', 'You', 'Your own words', 'me');
  const others = node(730, 186, 230, 'people', 'Everyone else', 'Their words', 'them');
  return picture(316, 'The call sound is taken out of the microphone, so your words and theirs stay apart', {
    flows: [flow(mic, aec, 'me'), flow(aec, you, 'me'), flow(sound, others, 'them', { a: 10, b: 10 }), flow(sound, aec, 'them', { a: -14, b: 16, label: 'what to take out' })],
    cards: [mic, sound, aec, you, others],
  });
}

function resilience() {
  const rows = [
    ['mic', 'Sound capture crashes', 'restart', 'It starts again', 'The parts become one file'],
    ['text', 'Speech to text crashes', 'sound', 'The sound is still recorded', 'And the window tells you'],
    ['people', 'Voice separation fails', 'lines', 'The text goes on', 'Without new voice labels'],
    ['sound', 'Microphone unplugged', 'mic', 'Another one is used', 'If there is one'],
    ['bolt', 'Computer too slow', 'text', 'The text is finished later', 'And the next call can start'],
    ['window', 'App closed too early', 'folder', 'The meeting is saved first', 'Text too, then the app closes'],
  ];
  const cards = [];
  const flows = rows.map(([i1, t1, i2, t2, s2], j) => {
    const a = node(120, 66 + j * 90, 300, i1, t1, '', 'stop');
    const b = node(560, 66 + j * 90, 320, i2, t2, s2, 'me');
    cards.push(a, b);
    return flow(a, b, 'me');
  });
  return picture(624, 'What happens when a part breaks: the recorder restarts, the sound is still recorded, the text goes on, another microphone is used, a slow computer finishes the text later, and the meeting is saved', {
    back: label(120, 44, 'What breaks') + label(560, 44, 'What happens'),
    flows,
    cards,
  });
}

function builds() {
  const push = node(30, 60, 180, 'branch', 'Push', 'Any branch', 'calm');
  const build = node(276, 60, 196, 'box', 'Build', 'Types, unit tests', 'app');
  const test = node(538, 60, 196, 'sound', 'Real test', 'Plays it a call', 'them');
  const release = node(800, 60, 170, 'down', 'Downloads', 'From main', 'me');
  const pr = node(30, 172, 180, 'branch', 'Pull request', 'Each change', 'calm');
  const docs = node(276, 172, 196, 'check', 'Docs check', 'Text, dates, links', 'app');
  return picture(290, 'A push is built and tested on a real system, and main becomes the downloads. A pull request also gets a docs check', {
    flows: [flow(push, build, 'app'), flow(build, test, 'them'), flow(test, release, 'me'), flow(pr, docs, 'app')],
    cards: [push, build, test, release, pr, docs],
  });
}

const make = {
  'how-it-works': howItWorks,
  services,
  'call-signs': callSigns,
  'line-journey': lineJourney,
  'summary-steps': summarySteps,
  'nothing-missed': nothingMissed,
  'file-steps': fileSteps,
  'jira-steps': jiraSteps,
  'email-steps': emailSteps,
  'ask-steps': askSteps,
  'brief-steps': briefSteps,
  echo,
  resilience,
  builds,
  'download-windows': () => button('Windows', '64-bit, zip', WINDOWS, 'me', false),
  'download-macos': () => button('macOS', 'Apple silicon, dmg', APPLE, 'app', false),
  'download-macos-intel': () => button('macOS', 'Intel, dmg', APPLE, 'app', false),
  'download-linux': () => button('Linux', '64-bit, deb', LINUX, 'them', false),
};
/** file name to its content; the docs check compares these with what is in docs/media */
export const drawings = Object.fromEntries(
  Object.entries(make).map(([name, draw]) => {
    edges = 0;
    return [`${name}.svg`, draw()];
  }),
);
if (process.argv[1] === import.meta.filename) for (const [file, svg] of Object.entries(drawings)) writeFileSync(path.join(import.meta.dirname, '../../docs/media', file), svg);
