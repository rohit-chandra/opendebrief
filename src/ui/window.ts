import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { AssistantsPage, assistantsLabel } from './assistants';
import { Briefs } from './brief';
import { Correct } from './correct';
import { dialogs } from './dialogs';
import { Export } from './export';
import { Find } from './find';
import { Guide } from './guide';
import { Notes } from './notes';
import { Past } from './past';
import { Player } from './player';
import type { AppState, Bridge } from './state';
import { el } from './el';
import { initials } from './faces';
import { Models, progress, SpeechModels, speechLabel, TIER } from './models';
import { AskRecording, canBring, drops, languages, Strip } from './recordings';
import { EmailSheet } from './email';
import { Styles } from './styles';
import { Summary } from './summary';
import { TalkTime } from './talk';
import { Tickets } from './tickets';
import { ticks } from './ticks';
import { Globe } from './globe';
import { Words } from './words';
import { day, length, time } from './when';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = $<HTMLButtonElement>('main');
const name = $<HTMLInputElement>('name');
const tabs = { summary: $('tab-summary'), lines: $('tab-lines'), talk: $('tab-talk') };
let tab: keyof typeof tabs = 'summary';
const language = $<HTMLSelectElement>('language');
const auto = $<HTMLInputElement>('auto');
const login = $<HTMLInputElement>('login');
const past = new Past($('past'), (dir) => openMeeting(dir, null));
const find = new Find($('found'), { open: openMeeting, ask, choose: () => models.open() });
const query = $<HTMLInputElement>('query');
const settings = $<HTMLDialogElement>('settings');
/** where the meeting that is being opened should show: a line of its transcript, or its summary */
let jump: number | 'summary' | null = null;
function openMeeting(dir: string, at: typeof jump): void {
  jump = at;
  void app.openMeeting(dir);
}
const globe = new Globe($<HTMLCanvasElement>('globe'), $('room'));
let state: AppState | undefined;
/** why a line could not be played, until something else is done */
let silent = '';
const player = new Player({
  changed: () => playing(),
  failed: (why) => {
    silent = why;
    if (state) render(state);
  },
});
const notes = new Notes($('jot'), (meeting, ms, text) => void app.note(meeting, ms, text));
const correct = new Correct($<HTMLDialogElement>('correct'), {
  people: () => app.people(),
  save: (lines, name) => void app.correct(lines, name),
});
const recordingWays = { do: (what: Parameters<Bridge['recordings']>[0]) => void app.recordings(what), begin: (...a: Parameters<Bridge['begin']>) => void app.begin(...a) };
const askRecording = new AskRecording($<HTMLDialogElement>('bring'), recordingWays);
const strip = new Strip($('strip'), recordingWays);

const exporting = new Export($<HTMLDialogElement>('export'), {
  save: (dir, format, parts) => app.exportMeeting(dir, format, parts),
  open: (what) => void app.openExported(what),
  name: (name) => void app.setName(name),
});

const LABEL: Record<AppState['phase'], string> = { setup: 'Download', idle: 'Start listening', starting: 'Starting', recording: 'Stop', stopping: 'Finishing the transcript' };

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

/** guide: the setup, one question at a time. home: before a meeting. live: while one is recorded. done: its transcript. past: the list of old ones. */
type View = 'guide' | 'home' | 'live' | 'done' | 'past';
const viewOf = (s: AppState): View => (s.phase === 'recording' || s.phase === 'stopping' ? 'live' : s.past ? 'past' : s.meeting && s.phase !== 'starting' ? 'done' : s.guide ? 'guide' : 'home');

function update(s: AppState): void {
  const opened = !state;
  state = s;
  const view = viewOf(s);
  if (view === 'guide' && document.body.dataset.view !== 'guide') guide.begin();
  if (document.body.dataset.view === view) return render(s);
  if (opened) {
    document.body.dataset.view = view;
    return render(s);
  }
  // from one view to the next, the parts they share move to their new places
  document.startViewTransition(() => {
    document.body.dataset.view = viewOf(state!);
    render(state!);
  });
}

type Meeting = NonNullable<AppState['meeting']>;
const when = (m: Meeting) => `${day(m.startedAt)}, ${time(m.startedAt)}`;
/** below the title of a finished meeting: when it was, unless that is the title, how long, and where it is */
function saved(s: AppState, m: Meeting, heard: boolean, name: string | null): string {
  if (m.writing) return `Saved in ${s.folder}`;
  if (!s.old) return !name ? (s.folder ?? '') : `${heard ? 'Transcript saved' : 'Nothing was heard. Saved'} in ${s.folder}`;
  const facts = [...(name ? [when(m)] : []), ...(heard ? [length(m.lines.at(-1)!.endMs).replace('Under', name ? 'under' : 'Under')] : [])];
  return facts.length ? `${facts.join(', ')}, saved in ${s.folder}` : (s.folder ?? '');
}

function render(s: AppState): void {
  const m = s.meeting;
  const on = s.phase === 'recording';
  const view = document.body.dataset.view as View;
  document.body.dataset.phase = s.phase;
  document.body.dataset.os = s.os;
  const unpacking = s.progress?.step === 'unpack';
  const downloading = s.progress && !unpacking ? `Downloading ${Math.floor(s.progress.part * 100)}%` : null;
  // the globe says how much, where there is one
  button.ariaLabel = downloading;
  text('label', s.progress ? (unpacking ? 'Unpacking, about 2 minutes' : globe.counts ? 'Downloading' : downloading!) : s.phase === 'setup' ? `${LABEL.setup} (${Math.round(s.download / 1e6)} MB)` : LABEL[s.phase]);
  $('fill').style.setProperty('--part', String(s.progress?.part ?? 0));
  button.classList.toggle('busy', !!s.progress);
  button.disabled = !!s.progress || s.phase === 'starting' || s.phase === 'stopping';
  text('error', s.error ?? '');
  $('error').hidden = !s.error;
  if (document.activeElement !== name) name.value = s.name;
  name.disabled = s.phase !== 'idle' && s.phase !== 'setup';
  auto.checked = s.auto;
  login.checked = s.login;
  language.value = s.language;
  language.disabled = name.disabled || !!s.progress;
  $('open').hidden = view !== 'done';
  $('prefs').hidden = view !== 'home' || s.phase === 'starting';
  if (view === 'live' || view === 'guide') settings.close();
  place(view === 'guide' ? $('guide') : settings);
  $('history').hidden = view === 'live';
  text('history', view === 'past' ? 'Back' : view === 'done' && s.find.query.trim() ? 'Back to results' : 'Past meetings');
  $('find').hidden = view !== 'past' || !s.past!.length;
  const looking = view === 'past' && !!s.find.query.trim();
  $('found').hidden = !looking;
  $('past').hidden = view !== 'past' || looking;
  if (view === 'past') {
    past.show(s.past!);
    find.show(s.find, s.summary);
  }
  // what is being typed is newer than what the app knows
  if (document.activeElement !== query) query.value = s.find.query;
  $<HTMLButtonElement>('ask').disabled = !query.value.trim();
  $('float').hidden = !on;
  text('float', s.bar ? 'Hide floating recorder' : 'Show floating recorder');
  $('call').hidden = !on;
  $('tracks').hidden = view !== 'live';

  // there is a model for English, but not for the language just chosen
  const other = s.language !== 'en' && s.speech.models.some((x) => x.ready);
  const heard = !!m && (m.lines.length > 0 || m.live.me.length > 0 || m.live.them.length > 0);
  const written = s.summary.meeting?.step === 'done' ? s.summary.meeting.minutes.title : null;
  const called = m?.title ?? written;
  const title = { guide: '', home: s.phase === 'setup' ? (other ? 'This language needs another model' : 'First, get the speech and voice models') : 'Ready for your next call', live: clock(Date.now() - (m?.startedAt ?? Date.now())), done: called ?? (m?.writing ? 'Finishing the transcript' : s.old ? when(m!) : heard ? 'Transcript saved' : 'Nothing was heard'), past: s.past?.length === 0 ? 'No meetings yet' : 'Past meetings' }[view];
  if (s.phase !== 'stopping') ticks($('title'), title);
  text('empty', {
    guide: '',
    home: s.phase === 'setup' ? other ? 'It runs on this computer, like the one for English, and is downloaded once.' : 'They run on this computer. They are downloaded once; after that nothing about your meetings leaves the computer.' : s.auto ? `Join a Teams, Zoom or Meet call and OpenDebrief starts by itself${s.login ? ', also after a restart' : ''}. It stops when the call ends.` : 'Join your call, then press Start listening. Headphones give the best result.',
    live: m && !m.ready ? 'Recording. The first words appear in a few seconds: the speech model is getting ready.' : 'Listening. Text appears here a second or two after someone speaks.',
    done: view === 'done' ? saved(s, m!, heard, called) : '',
    past: s.past?.length === 0 ? 'Each meeting you record appears here, with its date and time.' : 'Open one to read it, or ask a question about all of them.',
  }[view]);
  $('empty').hidden = view === 'live' && (heard || !on);

  globe.set(on && m ? m.level : { me: 0, them: 0 }, unpacking || s.phase === 'starting');
  globe.load(s.progress && { part: s.progress.part, unpacking }, s.phase !== 'setup');
  globe.show(view === 'guide' ? 'home' : view === 'home' || view === 'live' ? view : 'none');
  if (on && m) {
    text('mic', m.mic ?? 'Microphone');
    text('call', callText(s));
  }
  const warnings = !m || view === 'guide' || view === 'home' || view === 'past' ? [] : [...m.warnings, ...(on && m.behindMs > 8000 ? [`This computer is ${Math.round(m.behindMs / 1000)} seconds behind. Nothing is lost; the rest is written after you press Stop.`] : []), ...(view === 'done' && m.writing ? [`Still writing down the last ${left(m.behindMs)}. You can start your next call meanwhile, or close the window: nothing is lost.`] : [])];
  if (warnings.join('\n') !== [...$('warnings').children].map((p) => p.textContent).join('\n')) $('warnings').replaceChildren(...warnings.map((w) => el('p', '', w)));
  $('from-file').hidden = view !== 'past' || !canBring(s);
  $('rewrite').hidden = view !== 'done' || !!m?.writing || !(s.sound.me || s.sound.them) || s.recordings.job?.step !== undefined;
  text('rewrite', heard ? 'Redo transcript' : 'Write the transcript');
  strip.show(s.recordings, view, view === 'done' ? s.folder : null);
  askRecording.show(view === 'live' ? null : s.recordings.asking, s.language);
  // names can be corrected once no more lines come
  const done = view === 'done' && s.phase !== 'starting' && !m?.writing;
  transcript(m, s.old, done ? s : null, s.text);
  // until the last line is written, the summary has not begun and can still get a note
  notes.show(m && (on || m.writing) && (view === 'live' || view === 'done') ? m : null);
  if (view === 'live') jump = null;
  if (view === 'done' && jump !== null) {
    tab = jump === 'summary' ? 'summary' : 'lines';
    const line = jump;
    jump = null;
    // once the tab is on the screen
    if (line !== 'summary') queueMicrotask(() => source(line));
  }
  const both = view === 'done' && !!m && (heard || m.notes.length > 0) && !m.writing;
  $('tabs').hidden = !both;
  $('summary').hidden = !both || tab !== 'summary';
  $('lines').hidden = both && tab !== 'lines';
  $('talk').hidden = !both || tab !== 'talk';
  for (const [t, b] of Object.entries(tabs)) {
    b.ariaSelected = String(t === tab);
    b.tabIndex = t === tab ? 0 : -1;
  }
  // what is played must be in sight, and never go into a recording
  if (!done || $('lines').hidden) player.stop();
  if (!done) correct.close();
  if (!done) silent = '';
  $('changed').hidden = !both || !(silent || s.discarded || s.corrected);
  $('undo').hidden = !!silent;
  const c = s.corrected;
  const d = s.discarded;
  text('change', silent || (d ? `Discarded “${d.text}”.${d.ticket ? ` ${d.ticket} stays in Jira.` : ''}${d.kept ? ' You have changed minutes.md yourself, so it is still in that file.' : ''}` : c ? `${c.from} is now ${c.to} in ${c.lines === 1 ? 'one line' : `${c.lines} lines`}.${c.kept ? ' You have changed minutes.md yourself, so that file keeps the old name.' : ''}` : ''));
  const step = s.summary.meeting?.step;
  styles.show(both && tab === 'summary' && (step === 'done' || (s.summary.using && (step === 'none' || step === 'waiting' || step === 'writing'))) ? s.summary.style : null);
  if (both) summary.show(s.summary, m!.lines, m!.notes, called !== written, !!s.corrected, s.jira.tickets, s.email, s.jira.sending.length > 0);
  sheet.show(s.email);
  drafts.checked = s.email.on;
  if (both) talk.show(meeting, m!.lines);
  tickets.show(s.jira, both && s.summary.meeting?.step === 'done' ? { dir: s.folder!, startedAt: m!.startedAt, minutes: s.summary.meeting.minutes, lines: m!.lines } : null);
  $('share').hidden = !both;
  exporting.show(both ? { dir: s.folder!, title: m!.title, startedAt: m!.startedAt, lines: m!.lines, minutes: s.summary.meeting?.step === 'done' ? s.summary.meeting.minutes : null, me: s.name } : null);
  models.show(s.summary);
  assistants.show(s.assistants);
  speech.show(s.speech, s.phase === 'setup', !!s.progress);
  $('english').hidden = s.language !== 'en';
  text('pick', speechLabel(s.speech, s.phase === 'setup'));
  text('assist', assistantsLabel(s.assistants));
  words.show(s.words);
  $('spell').hidden = view !== 'home' || (s.phase !== 'idle' && s.phase !== 'setup');
  text('spell', s.words.length ? `Your words: ${s.words.length}` : 'Add names and jargon');
  briefs.show(s.calendar, view === 'home' && s.phase !== 'starting');
  if (view === 'live' || s.phase === 'starting') briefs.close();
  const coming = progress(s.summary);
  text('get', coming ?? (s.summary.using ? `${TIER[s.summary.using]} model` : 'Choose a model'));
  // the home page only speaks of the models while one is on its way, or didn't arrive, and of a calendar that can't be read
  const fetching = coming ?? (s.speech.download ? speechLabel(s.speech, false) : s.summary.error && !s.summary.using ? 'The summary model is missing' : s.calendar.step === 'on' && s.calendar.error ? 'Calendar problem' : null);
  $('fetching').hidden = view !== 'home' || s.phase === 'starting' || !fetching;
  text('fetching', fetching ?? '');
  const problem = settings.querySelector<HTMLElement>('.problem')!;
  problem.hidden = !s.error;
  problem.textContent = s.error;
  $('guide').hidden = view !== 'guide';
  if (view === 'guide') guide.show(s);
}

/** The name, the language and the switches exist once. They are in the guided setup while it is open, and in the settings otherwise. */
function place(within: HTMLElement): void {
  for (const slot of within.querySelectorAll<HTMLElement>('.slot')) {
    const control = $(slot.dataset.holds!);
    if (control.parentElement !== slot) slot.append(control);
  }
}

/** to the line in the transcript that something came from */
function source(line: number): void {
  choose('lines');
  const li = $('lines').children[line] as HTMLElement | undefined;
  li?.scrollIntoView({ block: 'center' });
  li?.classList.remove('found');
  requestAnimationFrame(() => li?.classList.add('found'));
}

function ask(question: string): void {
  clearTimeout(typing);
  void app.ask(question);
}

function choose(t: keyof typeof tabs): void {
  tab = t;
  if (state) render(state);
}
const models = new Models($<HTMLDialogElement>('models'), (tier) => void app.setModel(tier));
const guide = new Guide($<HTMLFormElement>('guide'), app, () => globe.counts);
const speech = new SpeechModels($<HTMLDialogElement>('speech'), (quality) => void app.setSpeech(quality));
const assistants = new AssistantsPage($<HTMLDialogElement>('assistants'), (what) => void app.assistants(what));
const words = new Words($<HTMLDialogElement>('words-box'), {
  save: (list) => void app.setWords(list),
  names: () => app.names(),
});
const tickets = new Tickets($<HTMLDialogElement>('tickets'), {
  jira: (what) => void app.jira(what),
  set: (what, value) => void app.setJira(what, value),
  projects: (search) => app.findProjects(search),
  boards: (search) => app.findBoards(search),
  people: (search) => app.findPeople(search),
  match: (names) => app.matchPeople(names),
  create: (dir, order) => void app.createTickets(dir, order),
  open: (task) => void app.openTicket(task),
});
const drafts = $<HTMLInputElement>('drafts');
drafts.onchange = () => void app.setEmail(drafts.checked);
const sheet = new EmailSheet($<HTMLDialogElement>('email'), () => state?.os === 'mac', {
  use: (way) => void app.setEmailWay(way),
  save: (dir, typed) => app.saveEmail(dir, typed),
  send: (dir) => app.openEmail(dir),
  copy: (dir) => app.copyEmail(dir),
});
const briefs = new Briefs($<HTMLDialogElement>('brief'), $<HTMLButtonElement>('next'), $<HTMLButtonElement>('calendar'), { calendar: (what, value) => app.calendar(what, value), open: (dir) => openMeeting(dir, 'summary') });
const face = (who: string) => ({ text: who === 'Other side' ? '?' : (/^Speaker (\d+)$/.exec(who)?.[1] ?? initials(who)), me: who === 'You', hue: hues.get(who) ?? 0 });
const talk = new TalkTime($('talk'), { face, source, name: (lines) => void correct.open(state!.meeting!.lines, lines) });
const styles = new Styles($<HTMLButtonElement>('style'), $('styles'), (style) => void app.setStyle(style));
const summary = new Summary($('summary'), {
  again: () => void app.call('again'),
  choose: () => models.open(),
  style: (style) => void app.setStyle(style),
  face,
  tickets: () => tickets.open(),
  email: () => sheet.open(),
  wantEmail: () => void app.setEmail(true),
  ticket: (task) => void app.openTicket(task),
  move: (at, task, off) => {
    silent = '';
    void app.moveTask(at, task.text, off);
  },
  source,
});

/** how much of a meeting is still to be written down */
const left = (ms: number) => (ms < 90_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : `${Math.round(ms / 60_000)} minutes`);

type Row = { line: Line; at: string; live: boolean };
const ICONS = { play: '<path class="go" d="M5 3.2v9.6L12.8 8z"/><path class="halt" d="M4 4h8v8H4z"/>', fix: '<path d="M10.6 2.6 13.4 5.4 5.6 13.2 2.4 13.6 2.8 10.4z"/>' };
const hues = new Map<string, number>();
let meeting = '';
/** which of its texts, see AppState */
let version = 0;

/** Rows are kept and changed in place, so text can be selected and only new lines move. */
function transcript(m: AppState['meeting'], old: boolean, done: AppState | null, now: number): void {
  const list = $('lines');
  const id = m ? `${m.startedAt} ${old}` : '';
  if (version !== now) {
    // the places of the lines are others now
    version = now;
    player.stop();
    correct.close();
    silent = '';
    // the same meeting, so its tab stays
    meeting = id;
  }
  if (meeting !== id) {
    meeting = id;
    hues.clear();
    player.stop();
    silent = '';
    // an old meeting that has no summary opens with its text
    tab = state?.summary.meeting?.step === 'none' && !m?.notes.length ? 'lines' : 'summary';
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
    if (who !== 'You' && (r.line.speaker || r.line.voice) && !hues.has(who)) hues.set(who, hues.size % 4);
    const key = [who, r.at, r.line.text, !!done, !!done?.sound[r.line.track], r.live, before === who].join('\n');
    before = who;
    if (li.dataset.key === key) return;
    li.dataset.key = key;
    li.className = `${who === 'You' ? 'me' : 'them'}${r.live ? ' live' : ''}${key.endsWith('true') ? ' same' : ''}`;
    li.dataset.hue = String(hues.get(who) ?? 0);
    const [face, head, p, play, fix] = li.children as unknown as HTMLElement[];
    face.textContent = r.line.track === 'them' && !r.line.speaker ? String(r.line.voice ?? '?') : initials(who);
    const name = head.children[0] as HTMLButtonElement;
    name.textContent = who;
    name.disabled = !done;
    name.title = done ? 'Correct this name' : '';
    head.children[1].textContent = r.at;
    p.textContent = r.line.text;
    fix.hidden = !done;
    play.hidden = !done?.sound[r.line.track];
    li.classList.toggle('heard', !play.hidden);
    fix.ariaLabel = `Correct who said this at ${r.at}`;
    play.ariaLabel = `Play the line at ${r.at}`;
  });
  while (list.children.length > rows.length) list.lastChild!.remove();
  // a row that was just drawn again can be the one that is playing
  if (player.line !== null) playing();
  if (atEnd) list.scrollTop = list.scrollHeight;
}

/** marks the line that is played */
function playing(): void {
  const now = player.line === null ? null : ($('lines').children[player.line] as HTMLElement | undefined);
  for (const li of $('lines').querySelectorAll('.playing')) if (li !== now) sounding(li, false);
  if (now) sounding(now, true);
}
function sounding(li: Element, on: boolean): void {
  li.classList.toggle('playing', on);
  const play = li.querySelector('.play')!;
  play.ariaLabel = play.ariaLabel!.replace(/^\w+/, on ? 'Stop' : 'Play');
}
$('lines').onclick = (e) => {
  const at = e.target as HTMLElement;
  const li = at.closest('li');
  const lines = state?.meeting?.lines;
  if (!li || !lines || state!.meeting!.writing || document.body.dataset.view !== 'done') return;
  const i = [...$('lines').children].indexOf(li);
  if (at.closest('.fix')) return void correct.open(lines, [i]);
  if (at.closest('.who')) {
    // the name stands above all the lines up to the next one
    const next = lines.findIndex((l, j) => j > i && speakerLabel(l) !== speakerLabel(lines[i]));
    return void correct.open(lines, lines.slice(i, next < 0 ? undefined : next).map((_, k) => i + k));
  }
  // text can still be selected, to copy it
  if (!at.closest('.play') && (!at.closest('p') || !getSelection()!.isCollapsed)) return;
  if (!state!.sound[lines[i].track]) return;
  silent = '';
  if (player.line === i) player.stop();
  else player.play(meeting, lines[i], i);
  render(state!);
};

function blank(): HTMLElement {
  const li = el('li', '', '');
  const face = el('span', 'face', '');
  face.ariaHidden = 'true';
  const head = el('div', 'head', '');
  head.append(el('button', 'who', ''), el('span', 'at', ''));
  li.append(face, head, el('p', '', ''), icon('play'), icon('fix'));
  return li;
}
function icon(which: keyof typeof ICONS): HTMLElement {
  const b = el('button', which, '');
  b.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">${ICONS[which]}</svg>`;
  b.title = which === 'fix' ? 'Correct who said this' : '';
  return b;
}
function text(id: string, value: string): void {
  const e = $(id);
  if (e.textContent !== value) e.textContent = value;
}

button.onclick = () => void app.call(state?.phase === 'setup' ? 'setup' : state?.phase === 'recording' ? 'stop' : 'start');
tabs.summary.onclick = () => choose('summary');
tabs.lines.onclick = () => choose('lines');
tabs.talk.onclick = () => choose('talk');
$('tabs').onkeydown = (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const all = Object.keys(tabs) as (keyof typeof tabs)[];
  choose(all[(all.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]);
  tabs[tab].focus();
};
$('prefs').onclick = () => settings.showModal();
dialogs([settings, $<HTMLDialogElement>('export'), $<HTMLDialogElement>('assistants')]);
$('again').onclick = () => void app.call('guide');
$('get').onclick = () => models.open();
$('assist').onclick = () => {
  assistants.open();
  assistants.show(state!.assistants);
};
$('fetching').onclick = () => {
  const s = state!;
  if (s.summary.download) models.open();
  else if (s.speech.download) speech.open();
  else if (s.summary.error && !s.summary.using) models.open();
  else briefs.open(null, true);
};
$('pick').onclick = () => speech.open();
$('share').onclick = () => exporting.open();
$('spell').onclick = () => void words.open();
$('open').onclick = () => void app.call('open');
$('rewrite').onclick = () => void app.recordings('again');
const chosen = $<HTMLInputElement>('file');
const bring = async (files: Iterable<File>) => {
  for (const f of files) await app.bring(f);
};
$('from-file').onclick = () => chosen.click();
chosen.onchange = () => {
  const files = [...(chosen.files ?? [])];
  // the same file can be chosen again
  chosen.value = '';
  void bring(files);
};
drops($('drop'), () => canBring(state) && document.querySelector('dialog[open]') === null, (files) => void bring(files));
$('history').onclick = () => void app.call(state?.past ? 'home' : 'past');
let typing: number | undefined;
query.oninput = () => {
  $<HTMLButtonElement>('ask').disabled = !query.value.trim();
  clearTimeout(typing);
  typing = window.setTimeout(() => void app.find(query.value), 120);
};
$('find').onsubmit = (e) => {
  e.preventDefault();
  if (query.value.trim()) ask(query.value);
};
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'f' || !(e.ctrlKey || e.metaKey) || $('find').hidden) return;
  e.preventDefault();
  query.select();
});
$('undo').onclick = () => {
  const d = state?.discarded;
  if (!d) return void app.call('undo');
  const m = state!.summary.meeting;
  const at = m?.step === 'done' ? (m.minutes.discarded ?? []).findIndex((t) => t.line === d.line && t.text === d.text) : -1;
  void app.moveTask(at, d.text, false);
};
$('float').onclick = () => void app.call('bar');
language.append(...languages());
language.onchange = () => void app.setLanguage(language.value);
auto.onchange = () => void app.setAuto(auto.checked);
login.onchange = () => void app.setLogin(login.checked);
name.onchange = () => void app.setName(name.value);
app.onState(update);
app.onBrief((id) => state && viewOf(state) !== 'live' && briefs.open(id));
void app.call('ready');
