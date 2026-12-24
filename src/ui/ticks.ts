/** A running clock whose digits keep still. The font's equal-width figures also widen the colon, so that one is set apart. */
export function ticks(e: HTMLElement, time: string): void {
  if (e.textContent === time) return;
  e.replaceChildren(
    ...time.split(/(:)/).map((part) => {
      const s = document.createElement('span');
      s.textContent = part;
      if (part === ':') s.className = 'colon';
      return s;
    }),
  );
}
