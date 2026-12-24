import { clock } from '../transcript';
import { ticks } from './ticks';
import type { BarState, Bridge } from './state';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const bar = $('bar');
const grip = $('grip');
const dots = [...$('dots').children] as HTMLElement[];
const still = matchMedia('(prefers-reduced-motion: reduce)');
/** one per dot, the same hues as the waves in the main window */
const HUES = {
  me: ['#ffe23a', '#ffc331', '#ffa426', '#ff8a1e', '#ff6a3c', '#ff4f58', '#ff3f7c'],
  them: ['#2cf4a0', '#22e4c8', '#12ceff', '#2ba6ff', '#4a8bff', '#7a78ff', '#a465ff'],
};
const NOTE: Record<BarState['phase'], string> = { recording: '', saving: 'Finishing the transcript', saved: 'Transcript saved', failed: 'Recording stopped' };

app.onBar((s) => {
  bar.dataset.phase = s.phase;
  bar.classList.toggle('open', s.open);
  if ($('note').textContent !== NOTE[s.phase]) $('note').textContent = NOTE[s.phase];
  const close = s.phase === 'recording' ? 'Hide this, keep recording' : 'Close';
  if ($('close').title !== close) $('close').ariaLabel = $('close').title = close;
  ticks($('time'), clock(Date.now() - s.startedAt));
  // the dots take the colour of whoever is louder, and grow into bars with the voice
  const mine = s.level.me > s.level.them;
  const loud = s.phase === 'recording' ? Math.min(1, Math.max(s.level.me, s.level.them) * 2.4) : 0;
  const most = s.open ? 19 : 8;
  const t = performance.now() / 1000;
  dots.forEach((d, i) => {
    const middle = 1 - Math.abs(i - 3) / 4.5;
    const sway = still.matches ? 0.8 : 0.62 + 0.38 * Math.sin(t * 9 + i * 1.9);
    d.style.height = `${3 + most * loud * middle * sway}px`;
    d.style.backgroundColor = s.phase !== 'recording' ? '' : loud > 0.06 ? HUES[mine ? 'me' : 'them'][i] : '';
  });
});

$('stop').onclick = () => void app.call('stop');
$('window').onclick = () => void app.call('window');
$('close').onclick = () => void app.call('bar');
const drop = () => {
  if (!grip.classList.contains('held')) return;
  grip.classList.remove('held');
  void app.call('drop');
};
grip.onpointerdown = (e) => {
  if (e.button || !bar.classList.contains('open')) return;
  grip.setPointerCapture(e.pointerId);
  grip.classList.add('held');
  void app.call('drag');
};
grip.onpointerup = drop;
grip.onlostpointercapture = drop;
