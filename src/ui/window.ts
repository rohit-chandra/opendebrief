import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { AssistantsPage, assistantsLabel } from './assistants';
import { Briefs } from './brief';
import { Correct } from './correct';
import { AskBar } from './askbar';
import { menu, type Item } from './menu';
import { iconButton } from './icons';
import { Sidebar } from './sidebar';
import { Export } from './export';
import { Guide } from './guide';
import { Notes } from './notes';
import { Near, Past, plural } from './past';
import { Player } from './player';
import { TRASH, type AppState, type Bridge } from './state';
import { dialogs } from './dialogs';
import { el } from './el';
import { initials } from './faces';
import type { About } from '../main/find';
import type { PastMeeting } from '../main/history';
import { Models, progress, SpeechModels, speechLabel, writerLabel } from './models';
import { AskRecording, canBring, drops, languages, Strip } from './recordings';
import { EmailSheet } from './email';
import { Remove } from './remove';
import { Styles } from './styles';
import { Summary } from './summary';
import { TalkTime } from './talk';
import { Tickets } from './tickets';
import { Globe } from './globe';
import { Words } from './words';
import { day, length, names, time } from './when';

const app = (window as unknown as { opendebrief: Bridge }).opendebrief;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = $<HTMLButtonElement>('main');
const name = $<HTMLInputElement>('name');
const language = $<HTMLSelectElement>('language');
const auto = $<HTMLInputElement>('auto');
const login = $<HTMLInputElement>('login');
const query = $<HTMLInputElement>('query');
/** the same search, on the page with all meetings */
const wideQuery = $<HTMLInputElement>('look');
const settings = $('settings');
const side = new Sidebar($('side'), $<HTMLButtonElement>('fold'));
const past = new Past($('all'), { open: openMeeting, search: look, ask: (q) => bar.ask(q, 'all') });
const near = new Near($('near'), { open: openMeeting, ask: (q) => bar.ask(q, 'all'), all: seeAll });
const bar = new AskBar($('dock'), { open: openMeeting, ask: (q, about) => void app.ask(q, about), choose: () => models.open(), fetch: (tier) => void app.setModel(tier, 'ask'), close: () => void app.call('hush') });
let meetings: PastMeeting[] = [];
/** what lies over the page at its right */
let drawer: 'lines' | 'note' | null = null;
/** the page that the button at the top goes back to */
type Page = Exclude<AppState['page'], 'done'>;
let from: Page = 'home';
function go(page: Page): void {
  side.chosen();
  // that page can still be narrowed to a person or a time
  if (page === 'past') void app.find(query.value, past.only);
  void app.call(page);
}
/** all that the search in the sidebar found */
function seeAll(): void {
  past.reset();
  go('past');
}
/** where the meeting that is being opened should show: a line of its transcript, or its summary */
let jump: number | 'summary' | null = null;
function openMeeting(dir: string, at: typeof jump): void {
  jump = at;
  side.chosen();
  void app.openMeeting(dir);
}
const globe = new Globe($<HTMLCanvasElement>('globe'), $('room'));
let state: AppState | undefined;
/** what was just done, or why a line could not be played, until something else is done */
let told = '';
const player = new Player({
  changed: () => playing(),
  failed: (why) => {
    told = why;
    if (state) render(state);
  },
});
const notes = new Notes($('jot'), (meeting, ms, text) => void app.note(meeting, ms, text), () => open('note'));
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

/** what to call the finished meeting in the window: its title, or when it was */
const named = (s: AppState): string => `“${s.meeting!.title || (s.summary.meeting?.step === 'done' && s.summary.meeting.minutes.title) || when(s.meeting!)}”`;
/** what was just deleted, shown for a moment above the list that it is gone from */
let removed = '';
const REMOVED_MS = 8000;
const remove = new Remove($<HTMLDialogElement>('remove'), {
  remove: (dir) => app.removeMeeting(dir),
  done: (what) => {
    const said = (removed = `${what} is in the ${TRASH[state!.os]}.`);
    setTimeout(() => {
      if (removed !== said) return;
      removed = '';
      render(state!);
    }, REMOVED_MS);
    render(state!);
  },
});

const LABEL: Record<AppState['phase'], string> = { setup: 'Download', idle: 'Start listening', starting: 'Starting', recording: 'Stop', stopping: 'Finishing' };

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

/** guide: the setup, one question at a time. The others are pages: see AppState.page */
type View = 'guide' | AppState['page'];
const viewOf = (s: AppState): View => (s.guide && s.page === 'home' && !s.call && s.phase !== 'starting' ? 'guide' : s.page === 'live' && !s.call ? 'home' : s.page);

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
    const now = document.body.dataset.view!;
    if (now !== 'done' && now !== 'guide') from = now as Page;
    document.body.dataset.view = viewOf(state!);
    render(state!);
  });
}

type Meeting = NonNullable<AppState['meeting']>;
const when = (m: Meeting) => `${day(m.startedAt)}, ${time(m.startedAt)}`;
/** the end of the path to the meeting's own folder. The menu behind the three dots opens that */
const inside = (folder: string) => folder.split(/[\\/]/).slice(-3, -1).join(' › ');
/** below the title of a finished meeting: when it was, unless that is the title, how long, and who spoke. Of a new one, where it is */
function saved(s: AppState, m: Meeting, heard: boolean, name: string | null): string {
  if (!s.old || m.writing) return s.folder ? `${heard || !name || m.writing ? 'Saved' : 'Nothing was heard. Saved'} in ${inside(s.folder)}` : '';
  const people = names([...new Set(m.lines.map(speakerLabel))].filter((p) => p !== 'Other side'));
  return [...(name ? [when(m)] : []), ...(heard ? [length(m.lines.at(-1)!.endMs)] : []), ...(people ? [people] : [])].join(' · ');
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
  // the call that was left is over
  if (from === 'live' && !s.call) from = 'home';
  $('brand').hidden = view !== 'guide';
  $('back').hidden = view !== 'done';
  text('where', { home: 'Home', past: 'All meetings', live: 'The call', settings: 'Settings' }[from]);
  $('back').ariaLabel = `Back to ${$('where').textContent!.toLowerCase()}`;
  side.during(view === 'live');
  for (const [page, id] of [['home', 'go-home'], ['past', 'history'], ['settings', 'prefs']]) $(id).ariaCurrent = view === page ? 'page' : 'false';
  place(view === 'guide' ? $('guide') : settings);
  settings.hidden = view !== 'settings';
  $('all').hidden = view !== 'past';
  $('page').hidden = view === 'past';
  recorder(s, view);
  // what is being typed is newer than what the app knows
  for (const field of [query, wideQuery]) if (document.activeElement !== field && typing === undefined) field.value = s.find.query;
  if (view === 'past') past.show(s.find.query, s.find.results);
  near.show(meetings, view === 'past' ? '' : s.find.query, s.find.results, view === 'done' ? s.folder : null);
  $('float').hidden = !on || view !== 'live';
  text('float', s.bar ? 'Hide floating recorder' : 'Show floating recorder');
  $('call').hidden = !on || view !== 'live';

  // there is a model for English, but not for the language just chosen
  const other = s.language !== 'en' && s.speech.models.some((x) => x.ready);
  const heard = !!m && (m.lines.length > 0 || m.live.me.length > 0 || m.live.them.length > 0);
  const written = s.summary.meeting?.step === 'done' ? s.summary.meeting.minutes.title : null;
  const called = m?.title ?? written;
  const title = {
    guide: '',
    home: s.call ? 'Listening' : s.phase === 'setup' ? (other ? 'This language needs another model' : 'First, get the speech and voice models') : s.phase === 'starting' ? 'Starting' : 'Press to listen',
    live: '',
    done: called ?? (m?.writing ? 'Finishing the transcript' : s.old && m ? when(m) : heard ? 'Transcript saved' : 'Nothing was heard'),
    past: '',
    settings: 'Settings',
  }[view];
  text('title', title);
  text('empty', {
    guide: '',
    home: s.call ? 'Press to go back to the call' : s.phase === 'setup' ? (other ? 'It runs on this computer, like the one for English, and is downloaded once.' : 'They run on this computer and are downloaded once. Nothing about your meetings leaves it.') : s.auto ? 'Or just join your call: it starts by itself' : 'Join your call first. Headphones give the best result',
    live: '',
    done: view === 'done' && m ? saved(s, m, heard, called) : '',
    past: '',
    settings: '',
  }[view]);
  $('title').hidden = !title;
  $('empty').hidden = !$('empty').textContent;
  $('caption').hidden = view !== 'live';
  if (view === 'live' && m) caption(m, on);

  globe.set(on && m ? m.level : { me: 0, them: 0 }, unpacking || s.phase === 'starting');
  globe.load(s.progress && { part: s.progress.part, unpacking }, s.phase !== 'setup');
  globe.show(view === 'guide' ? 'home' : view === 'home' || (view === 'live' && !s.find.answer) ? view : 'none');
  if (on && m && view === 'live') {
    text('call', callText(s));
    $('call').title = `Microphone: ${m.mic ?? 'the usual one'}`;
  }
  const warnings = !m || (view !== 'live' && view !== 'done') ? [] : [...m.warnings, ...(on && m.behindMs > 8000 ? [m.lighter ? `Catching up: the text is ${Math.round(m.behindMs / 1000)} seconds behind. Nothing is lost.` : `This computer is ${Math.round(m.behindMs / 1000)} seconds behind. Nothing is lost; the rest is written after you press Stop.`] : []), ...(view === 'done' && m.writing ? [`Still writing down the last ${left(m.behindMs)}. You can start your next call meanwhile, or close the window: nothing is lost.`] : [])];
  if (warnings.join('\n') !== [...$('warnings').children].map((p) => p.textContent).join('\n')) $('warnings').replaceChildren(...warnings.map((w) => el('p', '', w)));
  $('from-file').hidden = view !== 'past' || !canBring(s);
  strip.show(s.recordings, view, view === 'done' ? s.folder : null);
  askRecording.show(view === 'live' ? null : s.recordings.asking, s.language);
  // names can be corrected once no more lines come
  const done = view === 'done' && s.phase !== 'starting' && !m?.writing;
  const fresh = transcript(m, s.old, done && !s.call ? s : null, s.text) || view !== shown;
  if (shown === 'past' && view !== 'past') removed = '';
  shown = view;
  if (view === 'live') jump = null;
  if (view === 'done' && jump !== null) {
    drawer = jump === 'summary' ? null : 'lines';
    const line = jump;
    jump = null;
    // once the transcript is on the screen
    if (line !== 'summary') queueMicrotask(() => source(line));
  }
  // until the last line is written, the summary has not begun and can still get a note
  const noting = !!m && ((view === 'live' && on) || (view === 'done' && !!m.writing));
  const reading = !!m && (view === 'live' || (view === 'done' && (heard || !!m.writing)));
  if ((drawer === 'note' && !noting) || (drawer === 'lines' && !reading)) drawer = null;
  $('drawer').hidden = !drawer;
  document.body.classList.toggle('drawn', !!drawer);
  $('lines').hidden = drawer !== 'lines';
  notes.show(noting ? m : null, drawer === 'note');
  text('drawer-title', drawer === 'note' ? 'Your notes' : 'Transcript');
  for (const [id, what, there] of [['show-note', 'note', noting], ['show-lines', 'lines', reading]] as const) {
    $(id).hidden = !there;
    $(id).ariaPressed = String(drawer === what);
  }
  const both = view === 'done' && !!m && (heard || m.notes.length > 0) && !m.writing;
  $('result').hidden = !both;
  $('sharing').hidden = !both;
  $('menu').hidden = view !== 'done';
  bar.show(view === 'live' ? 'call' : view === 'done' ? 'meeting' : 'all', fresh, s.find.answer, s.summary);
  document.body.classList.toggle('answered', !!s.find.answer);
  // what is played must be in sight, and never go into a recording
  if (!done || s.call || drawer !== 'lines') player.stop();
  if (!done || s.call) correct.close();
  if (!done) remove.close();
  if (!done) told = '';
  $('changed').hidden = view === 'past' ? !removed : !both || !(told || s.discarded || s.corrected);
  $('undo').hidden = view === 'past' || !!told || !!s.call;
  const c = s.corrected;
  const d = s.discarded;
  text('change', view === 'past' ? removed : told || (d ? `Discarded “${d.text}”.${d.ticket ? ` ${d.ticket} stays in Jira.` : ''}${d.kept ? ' You have changed minutes.md yourself, so it is still in that file.' : ''}` : c ? `${c.from} is now ${c.to} in ${c.lines === 1 ? 'one line' : `${c.lines} lines`}.${c.kept ? ' You have changed minutes.md yourself, so that file keeps the old name.' : ''}` : ''));
  const step = s.summary.meeting?.step;
  styles.show(both && !s.call && (step === 'done' || (s.summary.using && (step === 'none' || step === 'waiting' || step === 'writing'))) ? s.summary.style : null);
  if (both) summary.show(s.summary, m!.lines, m!.notes, called !== written, !!s.corrected, s.jira.tickets, s.email, s.jira.sending.length > 0 || !!s.call);
  sheet.show(s.email);
  // it was asked for, and the summary has just become a draft
  if (wanted && s.email.draft) {
    wanted = false;
    sheet.open();
  }
  drafts.checked = s.email.on;
  if (both) talk.show(meeting, m!.lines);
  tickets.show(s.jira, both && s.summary.meeting?.step === 'done' ? { dir: s.folder!, startedAt: m!.startedAt, minutes: s.summary.meeting.minutes, lines: m!.lines } : null);
  exporting.show(both ? { dir: s.folder!, title: m!.title, startedAt: m!.startedAt, lines: m!.lines, minutes: s.summary.meeting?.step === 'done' ? s.summary.meeting.minutes : null, me: s.name } : null);
  models.show(s.summary);
  assistants.show(s.assistants);
  speech.show(s.speech, s.phase === 'setup', !!s.progress);
  $('english').hidden = s.language !== 'en';
  text('pick', speechLabel(s.speech, s.phase === 'setup'));
  text('assist', assistantsLabel(s.assistants));
  words.show(s.words);
  text('spell', s.words.length ? plural(s.words.length, 'word') : 'Add words');
  briefs.show(s.calendar, view === 'home' && s.phase !== 'starting');
  if (view === 'live' || s.phase === 'starting') briefs.close();
  const coming = progress(s.summary);
  text('get', coming ?? (s.summary.using ? writerLabel(s.summary.using) : 'Choose'));
  // the home page only speaks of the models while one is on its way, or didn't arrive, and of a calendar that can't be read
  const fetching = coming ?? (s.speech.download ? speechLabel(s.speech, false) : s.summary.error && !s.summary.using ? 'The summary model is missing' : s.calendar.step === 'on' && s.calendar.error ? 'Calendar problem' : null);
  $('fetching').hidden = view !== 'home' || s.phase === 'starting' || !fetching;
  text('fetching', fetching ?? '');
  $('guide').hidden = view !== 'guide';
  if (view === 'guide') guide.show(s);
}
/** the view that was drawn last */
let shown: View | undefined;
/** an email was asked for, and is on its way */
let wanted = false;

/** The one button that starts and stops: the globe itself on the home page, and in the bar beside the question during a call. The sidebar has a second way in. */
function recorder(s: AppState, view: View): void {
  const on = !!s.call;
  const to = view === 'live' ? $('controls') : view === 'home' && s.phase !== 'setup' ? $('room') : $('under');
  if (button.parentElement !== to) to === $('under') ? to.prepend(button) : to.append(button);
  button.hidden = view !== 'live' && view !== 'home';
  button.ariaLabel = view === 'home' && on ? 'Back to the call' : view === 'live' && s.phase === 'recording' ? 'Stop' : s.progress?.step === 'download' ? `Downloading ${Math.floor(s.progress.part * 100)}%` : null;
  if (view === 'home' && on) button.disabled = false;
  // moved only from page to page: a button that is put back at each update loses the press, the pointer and the keyboard that are on it
  const beside = view === 'done' ? $('acts') : $('controls');
  if ($('show-note').parentElement !== beside) beside.prepend($('show-note'), $('show-lines'));
  const rec = $<HTMLButtonElement>('rec');
  rec.hidden = view === 'guide' || view === 'live' || (view === 'home' && !on) || s.phase === 'setup';
  rec.disabled = s.phase === 'starting';
  rec.classList.toggle('on', on);
  rec.children[1].textContent = on ? 'Recording' : s.phase === 'starting' ? 'Starting' : 'Record';
  rec.title = on ? 'Back to the call' : 'Record';
  const past = on ? clock(Date.now() - s.call!.startedAt) : '';
  for (const c of document.querySelectorAll('.clock')) if (c.textContent !== past) c.textContent = past;
}

/** enough of a line to follow it. Of a longer one the end is shown, which is what is being said */
const CAPTION = 150;
function tail(words: string): string {
  if (words.length <= CAPTION) return words;
  const cut = words.slice(-CAPTION);
  return `… ${cut.slice(cut.indexOf(' ') + 1)}`;
}
/** what is being said, large, and the line before it */
function caption(m: Meeting, on: boolean): void {
  const lines = [...m.lines, ...m.live.them, ...m.live.me];
  const [now, before] = [lines.at(-1), lines.at(-2)];
  const [first, speaker, last] = $('caption').children as unknown as HTMLElement[];
  const who = now ? speakerLabel(now) : '';
  first.textContent = before ? tail(before.text) : '';
  speaker.textContent = who;
  speaker.className = `speaker${who === 'You' ? ' me' : ''}`;
  speaker.dataset.hue = String(hues.get(who) ?? 0);
  last.textContent = now ? tail(now.text) : !on ? 'Writing down the last words' : m.ready ? 'Listening' : 'Recording. The first words appear in a few seconds';
  last.classList.toggle('soft', !now);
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
  open('lines');
  const li = $('lines').children[line] as HTMLElement | undefined;
  li?.scrollIntoView({ block: 'center' });
  li?.classList.remove('found');
  requestAnimationFrame(() => li?.classList.add('found'));
}

/** shows this in the drawer, or puts it away. Called while a state is drawn, that shows it */
function open(what: typeof drawer): void {
  drawer = what;
  if (!state) return;
  render(state);
  const list = $('lines');
  if (what === 'lines' && document.body.dataset.view === 'live') list.scrollTop = list.scrollHeight;
}
let typing: number | undefined;
/** search, here and on the page with all meetings */
function look(words: string, only: string[] | null = past.only): void {
  clearTimeout(typing);
  typing = undefined;
  void app.find(words, document.body.dataset.view === 'past' ? only : null);
}
const models = new Models($<HTMLDialogElement>('models'), (what, command) => void app.setModel(what, command), () => void app.agents());
const guide = new Guide($<HTMLFormElement>('guide'), app, () => globe.counts);
const speech = new SpeechModels($<HTMLDialogElement>('speech'), (quality) => void app.setSpeech(quality));
const assistants = new AssistantsPage($<HTMLDialogElement>('assistants'), (what) => void app.assistants(what));
const words = new Words($<HTMLDialogElement>('words-box'), {
  save: (list) => app.setWords(list),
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
  ticket: (task) => void app.openTicket(task),
  move: (at, task, off) => {
    told = '';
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

/** Rows are kept and changed in place, so text can be selected and only new lines move. Says whether it is another meeting than before. */
function transcript(m: AppState['meeting'], old: boolean, done: AppState | null, now: number): boolean {
  const list = $('lines');
  const id = m ? `${m.startedAt} ${old}` : '';
  if (version !== now) {
    // the places of the lines are others now
    version = now;
    player.stop();
    correct.close();
    told = '';
    // the same meeting, so what is open beside it stays
    meeting = id;
  }
  const other = meeting !== id;
  if (other) {
    meeting = id;
    hues.clear();
    player.stop();
    told = '';
    // an old meeting opens with its text when nothing can write its summary
    drawer = old && (state?.summary.meeting?.step === 'none' || (!state?.summary.using && state?.summary.meeting?.step === 'waiting')) && !m?.notes.length ? 'lines' : null;
    list.replaceChildren();
  }
  if (!m) return other;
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
  return other;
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
  if (!li || !lines || state!.meeting!.writing || state!.call || document.body.dataset.view !== 'done') return;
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
  told = '';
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

button.onclick = () => void app.call(document.body.dataset.view === 'home' && state?.call ? 'live' : state?.phase === 'setup' ? 'setup' : state?.phase === 'recording' ? 'stop' : 'start');
$('rec').onclick = () => {
  side.chosen();
  void app.call(state?.call ? 'live' : 'start');
};
$('go-home').onclick = () => go('home');
$('history').onclick = () => go('past');
$('prefs').onclick = () => go('settings');
$('show-note').onclick = () => {
  open(drawer === 'note' ? null : 'note');
  if (drawer) $('note').focus();
};
$('show-lines').onclick = () => open(drawer === 'lines' ? null : 'lines');
$('drawer').firstElementChild!.append(iconButton('cross', 'Close', () => open(null)));
$('drawer').onkeydown = (e) => {
  // in the field for a note, Escape ends that note
  if (e.key === 'Escape' && e.target !== $('note')) open(null);
};
menu($<HTMLButtonElement>('sharing'), () => {
  const s = state!;
  const file: Item = { label: 'Word or PDF file', icon: 'page', id: 'share-file', act: () => exporting.open() };
  if (s.summary.meeting?.step !== 'done') return [file];
  return [
    {
      label: 'Follow-up email',
      icon: 'mail',
      id: 'share-email',
      act: () => {
        if (s.email.draft) return sheet.open();
        wanted = true;
        void app.wantEmail(s.folder!);
      },
    },
    file,
    ...(s.summary.meeting.minutes.tasks.length ? [{ label: 'Tasks to Jira', icon: 'ticket' as const, id: 'share-jira', act: () => tickets.open() }] : []),
    {
      label: 'Copy the summary',
      icon: 'copy',
      id: 'share-copy',
      act: () => {
        void app.call('copy').then(
          () => (told = 'The summary is copied.'),
          () => (told = 'The summary could not be copied.'),
        ).then(() => render(state!));
      },
    },
  ];
});
menu($<HTMLButtonElement>('menu'), () => {
  const s = state!;
  const step = s.summary.meeting?.step;
  return [
    { label: 'Open the folder', icon: 'folder', id: 'open', act: () => void app.call('open') },
    ...(s.summary.using && !s.call && !s.meeting?.writing && (step === 'done' || step === 'none') ? [{ label: step === 'done' ? 'Write the summary again' : 'Write the summary', icon: 'again' as const, id: 'rewrite', act: () => void app.call('again') }] : []),
    ...((s.sound.me || s.sound.them) && !s.call && !s.meeting?.writing && !s.recordings.job ? [{ label: s.meeting?.lines.length ? 'Redo the transcript' : 'Write the transcript', icon: 'lines' as const, id: 'redo', act: () => void app.recordings('again') }] : []),
    // its files are still being written until then
    ...(s.meeting && !s.meeting.writing ? [{ label: 'Delete this meeting', icon: 'trash' as const, id: 'delete', danger: true, act: () => remove.open(s.folder!, named(s), TRASH[s.os], s.jira.tickets.some((t) => t?.key)) }] : []),
  ];
});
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
$('spell').onclick = () => void words.open();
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
$('back').onclick = () => go(from);
const back = () => !$('back').hidden && !document.querySelector('dialog[open]') && $('back').click();
// the keys and the mouse button that go back in a browser do so here
document.addEventListener('keydown', (e) => {
  if (!(state?.os === 'mac' ? e.metaKey && e.key === '[' : e.altKey && e.key === 'ArrowLeft')) return;
  e.preventDefault();
  back();
});
document.addEventListener('mouseup', (e) => e.button === 3 && back());
dialogs(document.querySelectorAll('dialog'));
for (const field of [query, wideQuery]) {
  field.oninput = () => {
    clearTimeout(typing);
    typing = window.setTimeout(() => look(field.value), 120);
  };
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && field === query && query.value.trim()) {
      clearTimeout(typing);
      typing = undefined;
      seeAll();
    }
    if (e.key === 'Escape' && field.value) {
      field.value = '';
      look('');
    }
  };
}
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || document.body.dataset.view === 'guide' || document.querySelector('dialog[open]')) return;
  const act = { f: () => (document.body.dataset.view === 'past' ? wideQuery : query).select(), k: () => bar.focus(), b: () => $('fold').click() }[e.key.toLowerCase()];
  if (!act) return;
  e.preventDefault();
  act();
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
app.onMeetings((list) => {
  meetings = list;
  past.set(list);
  if (state) render(state);
});
app.onBrief((id) => state && !state.call && briefs.open(id));
void app.call('ready');
