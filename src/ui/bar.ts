import { clock } from '../transcript';
import { ticks } from './ticks';
import type { BarState, Bridge } from './state';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const bar = $('bar');
const grip = $('grip');
const dots = [...$('dots').children] as HTMLElement[];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const NOTE: Record<BarState['phase'], string> = { recording: '', saving: 'Finishing the transcript', saved: 'Transcript saved', failed: 'Recording stopped' };

app.onBar((s) => {
  bar.dataset.phase = s.phase;
  bar.classList.toggle('open', s.open);
  const began = s.phase === 'recording' && s.began;
  bar.classList.toggle('began', began);
  const note = began ? 'Recording' : NOTE[s.phase];
  if ($('note').textContent !== note) $('note').textContent = note;
  const close = s.phase === 'recording' ? 'Hide this, keep recording' : 'Close';
  if ($('close').title !== close) $('close').ariaLabel = $('close').title = close;
  ticks($('time'), clock(Date.now() - s.startedAt));
  // the dots take the colour of whoever is louder, and grow into bars with the voice
  const side = s.level.me > s.level.them ? 'me' : 'them';
  const loud = s.phase === 'recording' ? Math.min(1, Math.max(s.level.me, s.level.them) * 2.4) : 0;
  const most = s.open ? 19 : 8;
  const t = performance.now() / 1000;
  dots.forEach((d, i) => {
    const middle = 1 - Math.abs(i - 3) / 4.5;
    const sway = still.matches ? 0.8 : 0.62 + 0.38 * Math.sin(t * 9 + i * 1.9);
    d.style.height = `${3 + most * loud * middle * sway}px`;
    d.style.backgroundColor = s.phase !== 'recording' ? '' : loud > 0.06 ? `color-mix(in oklab, var(--${side}), var(--${side}-2) ${(i / 6) * 100}%)` : '';
  });
});

$('stop').onclick = () => void app.call('stop');
$('window').onclick = () => void app.call('window');
$('close').onclick = () => void app.call('bar');
// only used where the system won't say where the pointer is
bar.onpointerenter = () => void app.call('over');
bar.onpointerleave = () => void app.call('out');
const drop = () => {
  if (!grip.classList.contains('held')) return;
  grip.classList.remove('held');
  void app.call('drop');
};
grip.onpointerdown = (e) => {
  // whether it can be dragged is for the app to say: on a busy computer a press can come before the news that this has opened
  if (e.button) return;
  grip.setPointerCapture(e.pointerId);
  grip.classList.add('held');
  void app.dragBar(e.clientX, e.clientY);
};
grip.onpointerup = drop;
grip.onlostpointercapture = drop;
