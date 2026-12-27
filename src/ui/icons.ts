// The icons that the window draws itself. Those that are always there stand in ui/index.html.

const PATHS = {
  cross: 'm4 4 8 8M12 4l-8 8',
  wave: 'M2 7v2M5 4.5v7M8 2v12M11 5v6M14 7v2',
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
