import { gist } from './brief';
import { el } from './el';
import { faces } from './faces';
import { inWords, Ring } from './ring';
import type { Bridge } from './state';
import type { Brief } from '../brief/brief';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const card = document.getElementById('nudge')!;
const ring = new Ring();
let shown: Brief | undefined;

app.onNudge((b) => {
  shown = b;
  ring.set(b.start);
  const about = document.getElementById('about')!;
  about.replaceChildren(ring.box, el('span', 'about', '', el('span', 'title', b.title), el('span', 'facts', gist(b))), faces(b.people.map((p) => p.name), 3));
  about.ariaLabel = `${b.title}, ${inWords(b.start)}`;
  card.classList.remove('in');
  void card.offsetWidth;
  card.classList.add('in');
});
setInterval(() => shown && ring.set(shown.start), 5000);

document.getElementById('see')!.onclick = () => void app.nudge('open');
document.getElementById('close')!.onclick = () => void app.nudge('close');
card.onpointerenter = () => void app.nudge('stay');
card.onpointerleave = () => void app.nudge('go');
