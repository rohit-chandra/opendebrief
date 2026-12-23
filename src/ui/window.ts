import { clock, speakerLabel } from '../transcript';
import type { AppState, Bridge } from './state';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = $<HTMLButtonElement>('main');
const name = $<HTMLInputElement>('name');
let state: AppState | undefined;

const LABEL: Record<AppState['phase'], string> = { setup: 'Download speech model (475 MB)', idle: 'Start listening', starting: 'Loading the speech model', recording: 'Stop', stopping: 'Finishing the transcript' };

function callText(s: AppState): string {
  const c = s.meeting?.call;
  if (!c?.app && !c?.error) return 'Looking for a Teams, Zoom or Meet call';
  if (c.error === 'hidden') return 'The call window is minimised, so names stop. Restore it to get them back';
  if (c.error) return "The call window isn't visible. In a browser, keep the Meet tab in front";
  if (!c.people) return `${c.app}: no names visible yet`;
  return `${c.app}: ${c.people} ${c.people === 1 ? 'person' : 'people'}${c.talking.length ? `, ${c.talking.join(' and ')} talking` : ''}`;
}

function render(s: AppState): void {
  state = s;
  const on = s.phase === 'recording';
  document.body.dataset.phase = s.phase;
  button.textContent = s.progress ? (s.progress.step === 'unpack' ? 'Unpacking, about 2 minutes' : `Downloading ${Math.floor(s.progress.part * 100)}%`) : LABEL[s.phase];
  button.disabled = !!s.progress || s.phase === 'starting' || s.phase === 'stopping';
  $('error').textContent = s.error ?? '';
  $('error').hidden = !s.error;
  if (document.activeElement !== name) name.value = s.name;
  name.disabled = s.phase !== 'idle' && s.phase !== 'setup';
  const m = s.meeting;
  $('status').hidden = !on || !m;
  $('open').hidden = !m || on;
  $('empty').hidden = !!m?.lines.length || !!m?.partial.me || !!m?.partial.them;
  $('empty').textContent = s.phase === 'setup' ? 'The speech model runs on this computer. It is downloaded once; after that nothing about your meetings leaves the computer.' : on ? 'Listening. Text appears here a second or two after someone speaks.' : m ? 'Nothing was heard.' : 'Join your call, then press Start listening. Headphones give the best result.';
  if (!m) return;
  if (on) {
    ($('me') as unknown as HTMLMeterElement).value = m.level.me;
    ($('them') as unknown as HTMLMeterElement).value = m.level.them;
    $('mic').textContent = m.mic ?? 'Microphone';
    $('call').textContent = callText(s);
    $('time').textContent = clock(Date.now() - m.startedAt);
  }
  const warnings = [...m.warnings, ...(on && m.behindMs > 8000 ? [`This computer is ${Math.round(m.behindMs / 1000)} seconds behind. Nothing is lost; the rest is written after you press Stop.`] : [])];
  $('warnings').replaceChildren(...warnings.map((w) => el('p', '', w)));

  const list = $('lines');
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  const rows = m.lines.map((l) => row(speakerLabel(l), clock(l.startMs), l.text, l.track));
  if (m.partial.them) rows.push(row('Other side', '', m.partial.them, 'them live'));
  if (m.partial.me) rows.push(row('You', '', m.partial.me, 'me live'));
  list.replaceChildren(...rows);
  if (atEnd) list.scrollTop = list.scrollHeight;
}

function el(tag: string, cls: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
function row(who: string, at: string, text: string, cls: string): HTMLElement {
  const r = el('li', cls, '');
  r.append(el('span', 'who', who), el('span', 'at', at), el('p', '', text));
  return r;
}

button.onclick = () => void app.call(state?.phase === 'setup' ? 'setup' : state?.phase === 'recording' ? 'stop' : 'start');
$('open').onclick = () => void app.call('open');
name.onchange = () => void app.setName(name.value);
app.onState(render);
void app.call('ready');
