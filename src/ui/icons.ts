// The icons that the window draws itself. Those that are always there stand in ui/index.html.

const PATHS = {
  cross: 'm4 4 8 8M12 4l-8 8',
  wave: 'M2 7v2M5 4.5v7M8 2v12M11 5v6M14 7v2',
  tick: 'm3.5 8.5 3 3 6-7',
  down: 'm4.5 6.5 3.5 3.5 3.5-3.5',
  mail: 'M2 4h12v8.5H2zM2.4 4.4 8 8.8l5.6-4.4',
  ticket: 'M8 2 14 8l-6 6-6-6zM8 6l2 2-2 2-2-2z',
  copy: 'M6 6h7.5v7.5H6zM10 6V2.5H2.5V10H6',
  page: 'M4 2h5.5L12.5 5v9H4zM9 2.2V5.5h3.3',
  lines: 'M2.5 3.5h11M2.5 6.5h7M2.5 9.5h11M2.5 12.5h5',
  folder: 'M2 12.5v-9h4l1.5 2H14v7z',
  again: 'M13 8a5 5 0 1 1-1.6-3.6M13 2.5v2.7h-2.7',
  trash: 'M2.5 4.2h11M6 4V2.3h4V4M4 4.2l.7 9.5h6.6l.7-9.5M6.8 6.8v4.2M9.2 6.8v4.2',
  float: 'M2.5 3h11v7h-11zM6 13h4M8 10v3',
};
const SVG = 'http://www.w3.org/2000/svg';

export function icon(which: keyof typeof PATHS): SVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.classList.add('line');
  svg.ariaHidden = 'true';
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[which]);
  svg.append(path);
  return svg;
}

/** a round button that shows only an icon; its label is read aloud, and shown when the pointer rests on it */
export function iconButton(which: keyof typeof PATHS, label: string, act: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon';
  b.title = b.ariaLabel = label;
  b.append(icon(which));
  b.onclick = act;
  return b;
}
