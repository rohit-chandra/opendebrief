import { el } from './el';

export const initials = (who: string) => {
  const w = who.split(/\s+/).filter((x) => /^\p{L}/u.test(x));
  return who === 'You' ? 'You' : ([...(w[0] ?? '?')][0] + (w.length > 1 ? [...w.at(-1)!][0] : '')).toUpperCase();
};

export function face(name: string, hue: number): HTMLElement {
  const f = el('span', 'face', initials(name));
  f.ariaHidden = 'true';
  f.dataset.hue = String(hue % 4);
  return f;
}
/** a few people, one half over the next */
export function faces(names: readonly string[], most = 4): HTMLElement {
  const more = names.length - most;
  return el('span', 'faces', '', ...names.slice(0, more === 1 ? most + 1 : most).map((n, i) => face(n, i)), ...(more > 1 ? [el('span', 'face more', `+${more}`)] : []));
}
