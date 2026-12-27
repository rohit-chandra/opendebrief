// What all windows inside the window share: a cross in the corner, and a press beside the window closes it.

import { iconButton } from './icons';

export function dialogs(all: Iterable<HTMLDialogElement>): void {
  for (const box of all) {
    const close = iconButton('cross', 'Close', () => box.close());
    close.classList.add('close');
    // the last one for the keyboard, so that a window opens on what it is for; ui/style.css puts it on top
    box.append(close);
    box.addEventListener('click', (e) => {
      if (e.target === box) box.close();
    });
  }
}
