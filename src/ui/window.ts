import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import type { AppState, Bridge } from './state';
import { el } from './el';
import { Models, progress, TIER } from './models';
import { Summary } from './summary';
import { ticks } from './ticks';
import { Voices } from './voices';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = $<HTMLButtonElement>('main');
const name = $<HTMLInputElement>('name');
const tabs = { summary: $('tab-summary'), lines: $('tab-lines') };
let tab: keyof typeof tabs = 'summary';
const voices = new Voices($<HTMLCanvasElement>('voices'));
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

/** home: before a meeting. live: while one is recorded. done: its transcript. */
type View = 'home' | 'live' | 'done';
const viewOf = (s: AppState): View => (s.phase === 'recording' || s.phase === 'stopping' ? 'live' : s.meeting && s.phase === 'idle' ? 'done' : 'home');

function update(s: AppState): void {
  state = s;
  const view = viewOf(s);
  if (document.body.dataset.view === view) return render(s);
  // from one view to the next, the parts they share move to their new places
  document.startViewTransition(() => {
    document.body.dataset.view = viewOf(state!);
    render(state!);
  });
}

function render(s: AppState): void {
  const m = s.meeting;
  const on = s.phase === 'recording';
  const view = document.body.dataset.view as View;
  document.body.dataset.phase = s.phase;
  text('label', s.progress ? (s.progress.step === 'unpack' ? 'Unpacking, about 2 minutes' : `Downloading ${Math.floor(s.progress.part * 100)}%`) : LABEL[s.phase]);
  $('fill').style.setProperty('--part', String(s.progress?.part ?? 0));
  button.classList.toggle('busy', !!s.progress);
  button.disabled = !!s.progress || s.phase === 'starting' || s.phase === 'stopping';
  text('error', s.error ?? '');
  $('error').hidden = !s.error;
  if (document.activeElement !== name) name.value = s.name;
  name.disabled = s.phase !== 'idle' && s.phase !== 'setup';
  $('open').hidden = view !== 'done';
  $('float').hidden = !on;
  text('float', s.bar ? 'Hide floating recorder' : 'Show floating recorder');
  $('call').hidden = !on;
  $('tracks').hidden = view !== 'live';

  const heard = !!m && (m.lines.length > 0 || !!m.partial.me || !!m.partial.them);
  const written = s.summary.meeting?.step === 'done' ? s.summary.meeting.minutes.title : null;
  const title = { home: s.phase === 'setup' ? 'First, get the speech model' : 'Ready for your next call', live: clock(Date.now() - (m?.startedAt ?? Date.now())), done: heard ? (written ?? 'Transcript saved') : 'Nothing was heard' }[view];
  if (s.phase !== 'stopping') ticks($('title'), title);
  text('empty', {
    home: s.phase === 'setup' ? 'It runs on this computer. It is downloaded once; after that nothing about your meetings leaves the computer.' : 'Join your call, then press Start listening. Headphones give the best result.',
    live: 'Listening. Text appears here a second or two after someone speaks.',
    done: s.folder ?? '',
  }[view]);
  $('empty').hidden = view === 'live' && (heard || !on);

  voices.set(on && m ? m.level : { me: 0, them: 0 });
  if (on && m) {
    text('mic', m.mic ?? 'Microphone');
    text('call', callText(s));
  }
  const warnings = !m || view === 'home' ? [] : [...m.warnings, ...(on && m.behindMs > 8000 ? [`This computer is ${Math.round(m.behindMs / 1000)} seconds behind. Nothing is lost; the rest is written after you press Stop.`] : [])];
  if (warnings.join('\n') !== [...$('warnings').children].map((p) => p.textContent).join('\n')) $('warnings').replaceChildren(...warnings.map((w) => el('p', '', w)));
  transcript(m);
  const both = view === 'done' && heard;
  $('tabs').hidden = !both;
  $('summary').hidden = !both || tab !== 'summary';
  $('lines').hidden = both && tab !== 'lines';
  for (const [t, b] of Object.entries(tabs)) {
    b.ariaSelected = String(t === tab);
    b.tabIndex = t === tab ? 0 : -1;
  }
  if (both) summary.show(s.summary, m!.lines);
  models.show(s.summary);
  $('get').hidden = view !== 'home' || s.phase !== 'idle';
  text('get', progress(s.summary) ?? (s.summary.using ? `Summary model: ${TIER[s.summary.using]}` : 'Get summaries and tasks too'));
}

function choose(t: keyof typeof tabs): void {
  tab = t;
  if (state) render(state);
}
const models = new Models($<HTMLDialogElement>('models'), (tier) => void app.setModel(tier));
const summary = new Summary($('summary'), {
  again: () => void app.call('again'),
  choose: () => models.open(),
  face: (who) => ({ text: who === 'Other side' ? '?' : initials(who), me: who === 'You', hue: hues.get(who) ?? 0 }),
  // to the line in the transcript that an item came from
  source: (line) => {
    choose('lines');
    const li = $('lines').children[line] as HTMLElement | undefined;
    li?.scrollIntoView({ block: 'center' });
    li?.classList.remove('found');
    requestAnimationFrame(() => li?.classList.add('found'));
  },
});

type Row = { line: Pick<Line, 'track' | 'speaker' | 'text'>; at: string; live: boolean };
const hues = new Map<string, number>();
let meeting = 0;

/** Rows are kept and changed in place, so text can be selected and only new lines move. */
function transcript(m: AppState['meeting']): void {
  const list = $('lines');
  if (meeting !== (m?.startedAt ?? 0)) {
    meeting = m?.startedAt ?? 0;
    hues.clear();
    tab = 'summary';
    list.replaceChildren();
  }
  if (!m) return;
  const rows: Row[] = m.lines.map((l) => ({ line: l, at: clock(l.startMs), live: false }));
  for (const track of ['them', 'me'] as const) if (m.partial[track]) rows.push({ line: { track, speaker: null, text: m.partial[track] }, at: '', live: true });

  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  let before = '';
  rows.forEach((r, i) => {
    const li = (list.children[i] as HTMLElement | undefined) ?? list.appendChild(blank());
    const who = speakerLabel(r.line as Line);
    if (r.line.speaker && !hues.has(who)) hues.set(who, hues.size % 4);
    const key = [who, r.at, r.line.text, r.live, before === who].join('\n');
    before = who;
    if (li.dataset.key === key) return;
    li.dataset.key = key;
    li.className = `${r.line.track}${r.live ? ' live' : ''}${key.endsWith('true') ? ' same' : ''}`;
    li.dataset.hue = String(hues.get(who) ?? 0);
    const [face, head, p] = li.children;
    face.textContent = r.line.track === 'them' && !r.line.speaker ? '?' : initials(who);
    head.children[0].textContent = who;
    head.children[1].textContent = r.at;
    p.textContent = r.line.text;
  });
  while (list.children.length > rows.length) list.lastChild!.remove();
  if (atEnd) list.scrollTop = list.scrollHeight;
}

const initials = (who: string) => {
  const w = who.split(/\s+/).filter((x) => /^\p{L}/u.test(x));
  return who === 'You' ? 'You' : ([...(w[0] ?? '?')][0] + (w.length > 1 ? [...w.at(-1)!][0] : '')).toUpperCase();
};

function blank(): HTMLElement {
  const li = el('li', '', '');
  const face = el('span', 'face', '');
  face.ariaHidden = 'true';
  const head = el('div', 'head', '');
  head.append(el('span', 'who', ''), el('span', 'at', ''));
  li.append(face, head, el('p', '', ''));
  return li;
}
function text(id: string, value: string): void {
  const e = $(id);
  if (e.textContent !== value) e.textContent = value;
}

button.onclick = () => void app.call(state?.phase === 'setup' ? 'setup' : state?.phase === 'recording' ? 'stop' : 'start');
tabs.summary.onclick = () => choose('summary');
tabs.lines.onclick = () => choose('lines');
$('tabs').onkeydown = (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  choose(tab === 'summary' ? 'lines' : 'summary');
  tabs[tab].focus();
};
$('get').onclick = () => models.open();
$('open').onclick = () => void app.call('open');
$('float').onclick = () => void app.call('bar');
name.onchange = () => void app.setName(name.value);
app.onState(update);
void app.call('ready');
