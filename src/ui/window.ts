import { clock, speakerLabel } from '../transcript';
import { LANGUAGES } from '../languages';
import type { Line } from '../types';
import { Past } from './past';
import type { AppState, Bridge } from './state';
import { ticks } from './ticks';
import { Voices } from './voices';
import { day, length, time } from './when';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = $<HTMLButtonElement>('main');
const name = $<HTMLInputElement>('name');
const language = $<HTMLSelectElement>('language');
const past = new Past($('past'), (dir) => void app.openMeeting(dir));
const voices = new Voices($<HTMLCanvasElement>('voices'));
let state: AppState | undefined;

const LABEL: Record<AppState['phase'], string> = { setup: 'Download', idle: 'Start listening', starting: 'Loading the speech model', recording: 'Stop', stopping: 'Finishing the transcript' };

function callText(s: AppState): string {
  const c = s.meeting?.call;
  if (!c?.app && !c?.error) return 'Looking for a Teams, Zoom or Meet call';
  if (c.error === 'hidden') return 'The call window is minimised, so names stop. Restore it to get them back';
  if (c.error === 'not-trusted') return 'To get names, open System Settings, Privacy & Security, Accessibility, and turn on OpenDebrief';
  if (c.error === 'no-accessibility') return "This desktop has no accessibility service (AT-SPI), so names can't be read";
  if (c.error === 'not-running' && s.os === 'linux') return 'To get names, close the call app or browser once and open it again, then rejoin';
  if (c.error) return "The call window isn't visible. In a browser, keep the Meet tab in front";
  const where = s.meeting?.title ? `${s.meeting.title}, in ${c.app}` : c.app;
  if (!c.people) return `${where}: no names visible yet`;
  return `${where}: ${c.people} ${c.people === 1 ? 'person' : 'people'}${c.talking.length ? `, ${c.talking.join(' and ')} talking` : ''}`;
}

/** home: before a meeting. live: while one is recorded. done: its transcript. past: the list of old ones. */
type View = 'home' | 'live' | 'done' | 'past';
const viewOf = (s: AppState): View => (s.phase === 'recording' || s.phase === 'stopping' ? 'live' : s.past ? 'past' : s.meeting && s.phase !== 'starting' ? 'done' : 'home');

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

type Meeting = NonNullable<AppState['meeting']>;
const when = (m: Meeting) => `${day(m.startedAt)}, ${time(m.startedAt)}`;
/** below the title of a finished meeting: when it was, unless that is the title, how long, and where it is */
function saved(s: AppState, m: Meeting, heard: boolean): string {
  if (!s.old) return !m.title ? (s.folder ?? '') : `${heard ? 'Transcript saved' : 'Nothing was heard. Saved'} in ${s.folder}`;
  const facts = [...(m.title ? [when(m)] : []), ...(heard ? [length(m.lines.at(-1)!.endMs).replace('Under', m.title ? 'under' : 'Under')] : [])];
  return facts.length ? `${facts.join(', ')}, saved in ${s.folder}` : (s.folder ?? '');
}

function render(s: AppState): void {
  const m = s.meeting;
  const on = s.phase === 'recording';
  const view = document.body.dataset.view as View;
  document.body.dataset.phase = s.phase;
  document.body.dataset.os = s.os;
  text('label', s.progress ? (s.progress.step === 'unpack' ? 'Unpacking, about 2 minutes' : `Downloading ${Math.floor(s.progress.part * 100)}%`) : s.phase === 'setup' ? `${LABEL.setup} (${Math.round(s.download / 1e6)} MB)` : LABEL[s.phase]);
  $('fill').style.setProperty('--part', String(s.progress?.part ?? 0));
  button.classList.toggle('busy', !!s.progress);
  button.disabled = !!s.progress || s.phase === 'starting' || s.phase === 'stopping';
  text('error', s.error ?? '');
  $('error').hidden = !s.error;
  if (document.activeElement !== name) name.value = s.name;
  name.disabled = s.phase !== 'idle' && s.phase !== 'setup';
  language.value = s.language;
  language.disabled = name.disabled;
  $('open').hidden = view !== 'done';
  $('history').hidden = view === 'live';
  text('history', view === 'past' ? 'Back' : 'Past meetings');
  if (view === 'past') past.show(s.past!);
  $('float').hidden = !on;
  text('float', s.bar ? 'Hide floating recorder' : 'Show floating recorder');
  $('call').hidden = !on;
  $('tracks').hidden = view !== 'live';

  const heard = !!m && (m.lines.length > 0 || m.live.me.length > 0 || m.live.them.length > 0);
  const title = { home: s.phase === 'setup' ? 'First, get the speech and voice models' : 'Ready for your next call', live: clock(Date.now() - (m?.startedAt ?? Date.now())), done: m?.title ?? (s.old ? when(m!) : heard ? 'Transcript saved' : 'Nothing was heard'), past: s.past?.length === 0 ? 'No meetings yet' : 'Past meetings' }[view];
  if (s.phase !== 'stopping') ticks($('title'), title);
  text('empty', {
    home: s.phase === 'setup' ? 'They run on this computer. They are downloaded once; after that nothing about your meetings leaves the computer.' : 'Join your call, then press Start listening. Headphones give the best result.',
    live: 'Listening. Text appears here a second or two after someone speaks.',
    done: view === 'done' ? saved(s, m!, heard) : '',
    past: s.past?.length === 0 ? 'Each meeting you record appears here, with its date and time.' : 'Open one to read its transcript.',
  }[view]);
  $('empty').hidden = view === 'live' && (heard || !on);

  voices.set(on && m ? m.level : view === 'home' ? null : { me: 0, them: 0 });
  if (on && m) {
    text('mic', m.mic ?? 'Microphone');
    text('call', callText(s));
  }
  const warnings = !m || view === 'home' || view === 'past' ? [] : [...m.warnings, ...(on && m.behindMs > 8000 ? [`This computer is ${Math.round(m.behindMs / 1000)} seconds behind. Nothing is lost; the rest is written after you press Stop.`] : [])];
  if (warnings.join('\n') !== [...$('warnings').children].map((p) => p.textContent).join('\n')) $('warnings').replaceChildren(...warnings.map((w) => el('p', '', w)));
  transcript(m, s.old);
}

type Row = { line: Line; at: string; live: boolean };
const hues = new Map<string, number>();
let meeting = '';

/** Rows are kept and changed in place, so text can be selected and only new lines move. */
function transcript(m: AppState['meeting'], old: boolean): void {
  const list = $('lines');
  const id = m ? `${m.startedAt} ${old}` : '';
  if (meeting !== id) {
    meeting = id;
    hues.clear();
    list.replaceChildren();
  }
  if (!m) return;
  const rows: Row[] = m.lines.map((l) => ({ line: l, at: clock(l.startMs), live: false }));
  for (const l of [...m.live.them, ...m.live.me]) rows.push({ line: l, at: '', live: true });

  // a new line is followed to the end; an old transcript is read from the top
  const atEnd = !old && list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  let before = '';
  rows.forEach((r, i) => {
    const li = (list.children[i] as HTMLElement | undefined) ?? list.appendChild(blank());
    const who = speakerLabel(r.line);
    if ((r.line.speaker || r.line.voice) && !hues.has(who)) hues.set(who, hues.size % 4);
    const key = [who, r.at, r.line.text, r.live, before === who].join('\n');
    before = who;
    if (li.dataset.key === key) return;
    li.dataset.key = key;
    li.className = `${r.line.track}${r.live ? ' live' : ''}${key.endsWith('true') ? ' same' : ''}`;
    li.dataset.hue = String(hues.get(who) ?? 0);
    const [face, head, p] = li.children;
    face.textContent = r.line.track === 'them' && !r.line.speaker ? String(r.line.voice ?? '?') : initials(who);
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

function languages(): HTMLOptionElement[] {
  const called = new Intl.DisplayNames(['en'], { type: 'language' });
  const all = LANGUAGES.map((l) => new Option(called.of(l.split('-')[0]), l)).sort((a, b) => a.text.localeCompare(b.text));
  return [new Option('Detect it', 'auto'), ...all];
}
function blank(): HTMLElement {
  const li = el('li', '', '');
  const face = el('span', 'face', '');
  face.ariaHidden = 'true';
  const head = el('div', 'head', '');
  head.append(el('span', 'who', ''), el('span', 'at', ''));
  li.append(face, head, el('p', '', ''));
  return li;
}
function el(tag: string, cls: string, content: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = content;
  return e;
}
function text(id: string, value: string): void {
  const e = $(id);
  if (e.textContent !== value) e.textContent = value;
}

button.onclick = () => void app.call(state?.phase === 'setup' ? 'setup' : state?.phase === 'recording' ? 'stop' : 'start');
$('open').onclick = () => void app.call('open');
$('history').onclick = () => void app.call(state?.past ? 'home' : 'past');
$('float').onclick = () => void app.call('bar');
language.append(...languages());
language.onchange = () => void app.setLanguage(language.value);
name.onchange = () => void app.setName(name.value);
app.onState(update);
void app.call('ready');
