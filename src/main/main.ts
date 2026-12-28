import { app, BrowserWindow, clipboard, ipcMain, nativeTheme, net, protocol, shell } from 'electron';
import { isTier, type Tier } from '../minutes/model';
import { mkdirSync, promises as fs, readFileSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import * as path from 'node:path';
import { isWay, type Way } from '../email/email';
import { languageOf, type Language } from '../languages';
import { hasVoices, install, missingBytes, vadFile, voicesFile, type Fetch } from '../model/install';
import { filesOf, spareOf, isQuality, type Quality, type SpeechModel } from '../model/speech';
import type { Correction } from '../minutes/minutes';
import { isStyle, type Style } from '../minutes/styles';
import { othersIn, type CallSample } from '../names/attribute';
import { speakerLabel } from '../transcript';
import type { Line } from '../types';
import { cleanWords } from '../words';
import { TRASH, type AppState } from '../ui/state';
import { AGENT, isAgent, type Agent } from '../agents/agents';
import { Agents } from './agents';
import { Assistants } from './assistants';
import { Bar } from './bar';
import { calendarAccount } from './calendarWindow';
import { Calls } from './calls';
import type { Spot } from './barPlace';
import { cleanName, setSpeakers, speakerFor, suggestions } from './correct';
import { ModelProcess, type Engine, type VoicesProcess } from './engineProcess';
import { exporter } from './export';
import { allowNames } from './helpers';
import { Finder } from './find';
import { History, readMeeting, type PastMeeting } from './history';
import { jiraAccount } from './jiraWindow';
import { followUp } from './emailWindow';
import { byLogin, followMove, openAtLogin, openedAtLogin, opensAtLogin } from './login';
import { MinutesWriter, readForMinutes, savedMinutes } from './minutes';
import { CALL_APPS } from '../names/tracker';
import { missing } from './missing';
import { KEEP_MS, Models } from './models';
import { Recordings, tracksOf } from './recordings';
import { finished, Session, type SessionState } from './session';
import { answer, letGo, soundsIn } from './sound';
import { Speech } from './speech';
import { askPermissions, os, restartedForX11, usualSpeech, wayland } from './system';

const root = path.join(__dirname, '..');
// tests point these somewhere else
const data = process.env.OPENDEBRIEF_DATA ?? path.join(app.getPath('appData'), 'OpenDebrief');
app.setPath('userData', data);
const models = process.env.OPENDEBRIEF_MODELS ?? path.join(data, 'models');
/** where meetings are saved, in order of preference: Documents, the user's own folder, the app's data */
function places(): string[] {
  const set = process.env.OPENDEBRIEF_MEETINGS;
  let first = set;
  try {
    first ??= path.join(app.getPath('documents'), 'OpenDebrief');
  } catch {
    /* the system has no Documents folder on record */
  }
  return [...(first ? [first] : []), ...(set ? [] : [path.join(app.getPath('home'), 'OpenDebrief')]), path.join(data, 'meetings')];
}
const bin = process.env.OPENDEBRIEF_BIN ?? path.join(root, 'bin');
const exe = (name: string) => path.join(bin, process.platform === 'win32' ? `${name}.exe` : name);

const settingsFile = path.join(data, 'settings.json');
const settings: { name: string; bar: Spot; waiting: string[]; tier: Tier | null; /** the coding agent that writes the summaries instead of a model */ agent?: Agent | null; /** the user's own command for one */ agentCommand?: string; styles: [call: string, style: Style][]; speech: Quality; /** it couldn't keep up with the most accurate speech model */ slow?: boolean; language?: Language; asked: boolean; auto: boolean; words: string[]; email: boolean; emailWay: Way; /** the guided setup was gone through. Unknown until the first start of a version that has one */ setUp?: boolean } = (() => {
  try {
    const s = JSON.parse(readFileSync(settingsFile, 'utf8')) as { name?: unknown; waiting?: unknown; tier?: unknown; agent?: unknown; agentCommand?: unknown; styles?: unknown; speech?: unknown; slow?: unknown; language?: Language; asked?: unknown; auto?: unknown; words?: unknown; email?: unknown; emailWay?: unknown; setUp?: unknown; bar?: { x?: unknown; y?: unknown } | null };
    const bar = s.bar && Number.isFinite(s.bar.x) && Number.isFinite(s.bar.y) ? { x: s.bar.x as number, y: s.bar.y as number } : null;
    return { name: typeof s.name === 'string' ? s.name : '', bar, waiting: Array.isArray(s.waiting) ? s.waiting.filter((d) => typeof d === 'string') : [], tier: isTier(s.tier) ? s.tier : null, agent: isAgent(s.agent) ? s.agent : null, agentCommand: typeof s.agentCommand === 'string' ? s.agentCommand : '', styles: Array.isArray(s.styles) ? s.styles.filter((x): x is [string, Style] => Array.isArray(x) && typeof x[0] === 'string' && isStyle(x[1])) : [], speech: isQuality(s.speech) ? s.speech : usualSpeech, slow: s.slow === true, language: s.language, asked: s.asked === true, auto: s.auto !== false, words: cleanWords(s.words), email: s.email === true, emailWay: isWay(s.emailWay) ? s.emailWay : 'app', setUp: typeof s.setUp === 'boolean' ? s.setUp : undefined };
  } catch {
    return { name: '', bar: null, waiting: [], tier: null, styles: [], speech: usualSpeech, asked: false, auto: true, words: [], email: false, emailWay: 'app' };
  }
})();
function saveSettings(): void {
  mkdirSync(data, { recursive: true });
  writeFileSync(settingsFile, JSON.stringify(settings));
}

// on Linux, Electron replaces the memory allocator with one that ends a process asking for the 2 GB at once that a language
// model needs, so those processes run in a plain Node.js there
const plainNode = process.platform === 'linux' ? (process.env.OPENDEBRIEF_NODE ?? exe('node')) : undefined;
const agents = new Agents({ data, command: settings.agentCommand ?? '', changed: () => (assistants.offer(agents.state.found ?? []), show()) });
const minutes = new MinutesWriter({
  root: models,
  tier: settings.tier,
  agent: settings.agent,
  agents,
  script: path.join(__dirname, 'writer.mjs'),
  node: plainNode,
  waiting: settings.waiting,
  styles: settings.styles,
  myName: () => settings.name,
  save: (waiting, tier, styles, agent) => {
    settings.agent = agent;
    settings.styles = styles;
    settings.waiting = waiting;
    settings.tier = tier;
    saveSettings();
  },
  fetch: ((url, init) => net.fetch(url, init)) as Fetch,
  words: (e) => words(e, 'huggingface.co and hf.co'),
  changed: () => show(),
});

const finder = new Finder({
  script: path.join(__dirname, 'answerer.mjs'),
  node: plainNode,
  model: () => minutes.file,
  hold: () => minutes.hold('question'),
  release: () => minutes.release('question'),
  waiting: () => minutes.waiting,
  going: () => (session && state.call ? { dir: session.dir, ...session.state } : null),
  // the live text comes first: with little memory, or when it falls behind, a question waits for the end of the call
  able: () => free() || (state.phase === 'recording' && totalmem() >= SMALL_MEMORY && !!session?.state.ready && session.state.behindMs < BUSY_MS),
  changed: () => show(),
});

const speech = new Speech({
  root: models,
  choice: settings.speech,
  usual: settings.slow ? 'light' : usualSpeech,
  save: (choice, slow) => {
    settings.speech = choice;
    if (slow) settings.slow = true;
    saveSettings();
  },
  fetch: ((url, init) => net.fetch(url, init)) as Fetch,
  extractScript: path.join(__dirname, 'extract.js'),
  words: (e) => words(e),
  changed: () => show(),
});

const jira = jiraAccount({
  data,
  raise: () => raise(),
  changed: () => show(),
  helper: () => {
    const { using } = minutes.state;
    // what the user's own command can do is not known
    return isAgent(using) && using !== 'custom' ? { name: AGENT[using], jira: () => agents.jira(using), make: (server, all, project, type) => agents.tickets(using, server, all, project, type) } : null;
  },
  meeting: () => summedUp(),
});

const email = followUp({
  on: settings.email,
  way: settings.emailWay,
  people: (dir) => {
    try {
      const { me, people } = readForMinutes(dir, settings.name);
      return { me, others: people.filter((p) => p !== 'You') };
    } catch {
      return { me: settings.name || null, others: [] };
    }
  },
  keep: (on, way) => {
    settings.email = on;
    settings.emailWay = way;
    saveSettings();
  },
  changed: () => show(),
});

const calendar = calendarAccount({
  data,
  root,
  window: () => win,
  raise: () => raise(),
  changed: () => show(),
  myName: () => settings.name,
  meetings: () => history.list(places()),
  free: () => free() && !writing.size,
});

const assistants = new Assistants({ data, root, os, node: plainNode, sharing: () => ({ places: places(), name: settings.name }), changed: () => show() });

exporter({
  root,
  window: () => win,
  meeting: () => {
    if (!viewing || viewing.state.writing) return null;
    const m = minutes.show(viewing.dir).meeting;
    return { dir: viewing.dir, title: viewing.state.title, startedAt: viewing.state.startedAt, lines: viewing.state.lines, minutes: m?.step === 'done' ? m.minutes : null, me: settings.name };
  },
});

let win: BrowserWindow | undefined;
let session: Session | undefined;
/** recordings that are over, whose text is still being written */
const writing = new Set<Session>();
/** below this, the speech and summary models don't stay loaded side by side */
const SMALL_MEMORY = 12 * 2 ** 30;
/** this far behind, the live text needs all of the computer */
const BUSY_MS = 5000;
/** the finished meeting in the window: the one that just ended, or an old one */
let viewing: { dir: string; state: SessionState; old: boolean; last?: { change: Correction; speakers: Map<number, string | null>; kept: boolean }; dropped?: NonNullable<AppState['discarded']> } | null = null;
/** the finished meeting in the window, once it has its summary */
function summedUp() {
  const m = viewing && !viewing.state.writing && minutes.show(viewing.dir).meeting;
  return viewing && m && m.step === 'done' ? { dir: viewing.dir, title: viewing.state.title ?? m.minutes.title, startedAt: viewing.state.startedAt, lines: viewing.state.lines, minutes: m.minutes } : null;
}
const history = new History();
/** all finished meetings, newest first */
let meetings: PastMeeting[] = [];
/** Reads the folders again, of which only the changed ones take time. */
async function refresh(): Promise<void> {
  meetings = await history.list(places());
  // the one that is being recorded has its own place in the window
  if (state.call) meetings = meetings.filter((m) => m.dir !== session?.dir);
  void finder.open(meetings);
  if (win && !win.isDestroyed()) win.webContents.send('meetings', meetings);
}
const cores = cpus().length;
const newEngine = (m: SpeechModel, threads: number, words: string[], spare?: SpeechModel): Engine => new ModelProcess(process.env.OPENDEBRIEF_ENGINE ?? path.join(__dirname, 'engine.js'), { t: 'load', speech: filesOf(models, m), spare: spare && filesOf(models, spare), vad: vadFile(models), threads, words });
const newVoices = (): VoicesProcess | undefined => (hasVoices(models) ? new ModelProcess(path.join(__dirname, 'voices.js'), { t: 'load', model: voicesFile(models), threads: cores >= 8 ? 2 : 1 }) : undefined);
const loaded = new Models({
  // half the cores at most, so the call itself stays smooth
  engine: (m, words, spare) => newEngine(m, Math.min(4, Math.max(1, Math.floor(cores / 4))), words, spare),
  voices: newVoices,
  // with little memory, the summary model needs the room at once
  keepMs: totalmem() < SMALL_MEMORY ? 0 : KEEP_MS,
});
/** sound that is already there: a meeting's recording once more, or a file from elsewhere */
const recordings = new Recordings({
  temp: path.join(data, 'unfinished'),
  places,
  recorder: exe('opendebrief-audio'),
  myName: () => settings.name,
  model: (l) => speech.now(l)!,
  getModels: async (l, part, signal) => {
    if (speech.now(l)) return;
    const wanted = speech.wanted(l);
    const bytes = missingBytes(models, wanted);
    await install(models, wanted, { fetch: ((url, init) => net.fetch(url, init)) as Fetch, extractScript: path.join(__dirname, 'extract.js'), signal, onProgress: (p) => part(p.step === 'download' ? p.bytes / bytes : 1) });
    need();
  },
  // its own processes: the ones for calls answer in the order they were asked, and a call can't wait for an hour of old sound
  load: (m) => ({ engine: newEngine(m, Math.min(4, Math.max(1, Math.floor(cores / 2))), settings.words), voices: newVoices() ?? null }),
  // a call comes first, and then its text and summary
  free: () => free() && !writing.size && (totalmem() < SMALL_MEMORY || !minutes.waiting),
  busy: (on) => {
    if (totalmem() >= SMALL_MEMORY) return;
    if (on) minutes.hold('file');
    else minutes.release('file');
  },
  settled: (dir) => !(viewing?.dir === dir && jira.state.sending.length),
  written: (dir, how) => {
    jira.forget(dir);
    if (how === 'back') minutes.reread(dir);
    else minutes.restart(dir);
    if (viewing?.dir === dir) void showAgain(dir);
    void refresh();
  },
  words: (e) => words(e),
  changed: () => show(),
});
let bar: Bar | undefined;
const state: AppState = { os, guide: null, page: 'home', call: null, phase: 'setup', download: 0, progress: null, error: null, name: settings.name, language: 'auto', folder: null, meeting: null, old: false, sound: { me: false, them: false }, corrected: null, discarded: null, find: finder.state, bar: false, auto: settings.auto, login: false, words: settings.words, summary: minutes.show(undefined), speech: speech.show('auto'), jira: jira.show(undefined, undefined), calendar: calendar.account.state, email: email.show(null, ''), recordings: recordings.state, text: 0, assistants: assistants.state };
/** the voices could not be downloaded, so people record without them until the next start */
let noVoicesYet = false;
/** what this language needs: after the choice of a language or a model, and at the start */
function need(): void {
  if (!free()) return;
  state.phase = speech.now(state.language) && (hasVoices(models) || noVoicesYet) ? 'idle' : 'setup';
  state.download = missingBytes(models, speech.wanted(state.language));
}

/** starts and stops with the calls, while the user wants that */
const calls = new Calls(exe('opendebrief-callwindow'), {
  phase: () => state.phase,
  start: (id) => void start(CALL_APPS[id].name),
  stop: (why) => {
    session?.log(`the call is over: ${why}`);
    void stop();
  },
});

let queued = false;
/** how many summaries the list of meetings knows of */
let summaries = 0;
/** at most ten updates a second reach the window */
function show(): void {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    const going = state.phase === 'recording' || state.phase === 'stopping' ? session : undefined;
    state.call = going ? { startedAt: going.state.startedAt } : null;
    const shown = going && state.page !== 'done' ? going : viewing;
    state.meeting = shown?.state ?? null;
    state.folder = shown?.dir ?? null;
    state.old = shown === viewing && !!viewing?.old;
    const finishedOne = shown === viewing ? viewing : null;
    // what is played now would be in the recording
    state.sound = finishedOne && !going ? soundsIn(finishedOne.dir) : { me: false, them: false };
    const last = finishedOne?.last;
    state.corrected = last ? { from: last.change.from, to: last.change.to, lines: last.change.lines.length, kept: last.kept } : null;
    state.discarded = finishedOne?.dropped ?? null;
    state.bar = bar?.shown ?? false;
    state.summary = minutes.show(viewing?.dir);
    state.speech = speech.show(state.language);
    const min = state.summary.meeting?.step === 'done' ? state.summary.meeting.minutes : undefined;
    state.jira = jira.show(viewing?.dir, min?.tasks, min?.discarded);
    state.email = email.show(summedUp(), settings.name);
    // an answer must not cost any of the live text
    if (going && going.state.behindMs > BUSY_MS) finder.spare();
    if (summaries !== minutes.written) {
      summaries = minutes.written;
      void refresh();
    }
    if (win && !win.isDestroyed()) win.webContents.send('state', state);
    const m = state.meeting;
    bar?.update({ phase: barPhase(), began, startedAt: m?.startedAt ?? 0, level: m?.level ?? { me: 0, them: 0 } });
  }, 100);
}

/** why the system didn't let the app open at login */
let refused: string | null = null;
/** set when a recording ends, until the floating recorder has said so */
let ending: 'saved' | 'saving' | 'failed' | null = null;
/** set for a moment when a recording has started by itself, so that the floating recorder says so */
let began = false;
const BEGAN_MS = 6000;
const barPhase = () => ending ?? (state.phase === 'stopping' ? 'saving' : 'recording');
/** follow the calls, if the user wants that. Nothing is recorded before they were asked */
const listen = () => calls.turn(settings.auto && !!settings.setUp);
const raise = () => {
  closing = false;
  listen();
  win?.show();
  if (win?.isMinimized()) win.restore();
  win?.focus();
  if (os === 'mac') app.focus({ steal: true });
};

const words = (e: unknown, hosts = 'github.com and release-assets.githubusercontent.com') => {
  const m = e instanceof Error ? e.message : String(e);
  return /net::|fetch failed|ENOTFOUND|ECONN/.test(m) ? `The download server could not be reached. Check your connection, or ask IT to allow ${hosts}.` : m;
};

async function setup(): Promise<void> {
  if (state.phase !== 'setup' || state.progress) return;
  state.error = null;
  const wanted = speech.wanted(state.language);
  const bytes = missingBytes(models, wanted);
  state.progress = { step: 'download', part: 0 };
  show();
  try {
    await install(models, wanted, {
      // Electron's own network, so the company's proxy and certificates apply
      fetch: ((url, init) => net.fetch(url, init)) as Fetch,
      extractScript: path.join(__dirname, 'extract.js'),
      onProgress: (p) => {
        state.progress = p.step === 'download' ? { step: 'download', part: p.bytes / bytes } : { step: 'unpack', part: 1 };
        show();
      },
    });
  } catch (e) {
    state.error = words(e);
    // without the voice model the app still writes down what is said; it is offered again at the next start
    noVoicesYet = !!speech.now(state.language);
    if (noVoicesYet && !hasVoices(models)) state.error += ' You can record, but voices are not told apart until this download works.';
  }
  state.progress = null;
  need();
  spare();
  show();
}

/**
 * Records at once: the models load beside it, and then catch up. Called while a recording is being stopped, it waits for its sound only.
 * by: the call app whose call started this, or nothing when the user did.
 */
async function start(by?: string): Promise<void> {
  if (state.phase === 'stopping') {
    enough();
    await stopping;
  }
  if (state.phase !== 'idle') return;
  state.phase = 'starting';
  state.error = null;
  minutes.hold('recording');
  finder.yield();
  speech.pause();
  calendar.hush();
  show();
  try {
    const gone = missing([exe('opendebrief-audio'), exe('opendebrief-callwindow')], process.platform === 'win32');
    if (gone) throw new Error(gone);
    const using = speech.now(state.language)!;
    const { engine, voices } = loaded.take(using, settings.words, spareOf(state.language, using));
    await askPermissions(!settings.asked);
    if (!settings.asked) {
      settings.asked = true;
      saveSettings();
    }
    session = new Session(places(), { audio: exe('opendebrief-audio'), callWindow: exe('opendebrief-callwindow') }, engine, voices, settings.name ? [settings.name] : [], state.language, using.name, show, (why) => {
      state.error = why;
      void stop();
    });
    session.follow = calls;
    session.slower = () => speech.slower();
    await session.start();
    if (settings.words.length) session.log(`own words: ${settings.words.length}`);
    if (by) session.log(`started by itself: a call in ${by}`);
    state.phase = 'recording';
    state.page = 'live';
    state.call = { startedAt: session.state.startedAt };
    viewing = null;
    state.guide = null;
    ending = null;
    bar?.hide();
    bar?.show(win);
    if (by) sayBegan();
  } catch (e) {
    state.phase = 'idle';
    state.error = words(e);
    settle();
  }
  show();
}

/** Nobody pressed anything, so the recorder opens for a moment: it says what is happening, and Stop is right there. */
function sayBegan(): void {
  const about = session;
  began = true;
  bar?.pin();
  setTimeout(() => {
    began = false;
    if (session === about && state.phase === 'recording') bar?.unpin();
    show();
  }, BEGAN_MS);
}

/** After Stop, the window waits this long for the last words. Then it is free for the next call, and the text goes on beside it. */
const LAST_WORDS_MS = 10_000;
let stopping: Promise<void> = Promise.resolve();
/** the next call begins: don't wait for the last words */
let enough = () => {};

function stop(): Promise<void> {
  if (state.phase === 'recording') stopping = end(session!);
  return stopping;
}

async function end(s: Session): Promise<void> {
  state.phase = 'stopping';
  const waited = new Promise<void>((r) => (enough = r));
  show();
  const { written } = await s.stop();
  writing.add(s);
  minutes.expect(s.dir);
  const all = written.then(() => {
    writing.delete(s);
    minutes.add(s.dir);
    settle();
    void refresh();
    show();
  });
  const late = setTimeout(enough, LAST_WORDS_MS);
  await Promise.race([all, waited]);
  clearTimeout(late);
  state.phase = 'idle';
  state.call = null;
  void refresh();
  // somebody who reads another meeting meanwhile goes on reading
  if (state.page === 'live' || state.page === 'home') {
    viewing = { dir: s.dir, state: s.state, old: false };
    state.page = 'done';
  }
  settle();
  if (state.error) {
    // the main window may be minimised, so this one says that nothing is being recorded any more
    ending = 'failed';
    bar?.show(win);
    bar?.pin();
  } else {
    const how = (ending = writing.has(s) ? 'saving' : 'saved');
    setTimeout(() => {
      if (ending !== how) return;
      bar?.hide();
      show();
    }, 2200);
  }
  show();
}

/** With nothing left to record or write down, the summaries go on, and the models are let go after a while. */
function settle(): void {
  if (!free() || writing.size) return;
  loaded.rest();
  finder.resume();
  minutes.release('recording');
  spare();
}

/** The model that takes over on a slow computer, fetched while nothing else goes on. */
function spare(): void {
  if (state.phase === 'idle' && !writing.size) void speech.prepare(state.language);
}

/** the window was closed; opening the app again takes that back */
let closing = false;
async function finish(): Promise<void> {
  // no call starts a recording any more
  calls.turn(false);
  while (closing && (!free() || writing.size || recordings.busy)) {
    // also a recording that begins while the window is out of sight
    await stop();
    if (closing) win?.hide();
    await new Promise((r) => setTimeout(r, 250));
  }
  if (closing) win?.close();
}

/** Another page of the window. A recording goes on meanwhile. */
function turn(page: Exclude<AppState['page'], 'done'>): void {
  if (state.phase === 'starting' || (page === 'live' && !state.call)) return;
  state.page = page;
  finder.leave();
  viewing = null;
  if (!state.progress && free()) state.error = null;
  show();
}

/** the meeting in the window has another text */
async function showAgain(dir: string): Promise<void> {
  const m = await readMeeting(dir);
  if (!m || viewing?.dir !== dir) return;
  viewing = { dir, state: finished(m.startedAt, m.title, m.lines, m.notes, []), old: true };
  state.text++;
  show();
}

/** What the user presses about recordings. The window can name only the meeting it shows, or the one just made ready. */
function recordingsDo(what: unknown): void {
  const { ready } = recordings.state;
  if (what === 'again') {
    if (viewing && !viewing.state.writing && free() && tracksOf(viewing.dir).length) recordings.again({ dir: viewing.dir, title: viewing.state.title ?? savedMinutes(viewing.dir)?.title ?? new Date(viewing.state.startedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }), startedAt: viewing.state.startedAt });
  } else if (what === 'back') {
    const dir = recordings.state.asking ? viewing?.dir : ready?.dir;
    if (dir) recordings.back(dir);
  } else if (what === 'forget') recordings.forget();
  else if (what === 'cancel') recordings.cancel();
  else if (what === 'away') recordings.putAway();
  else if (what === 'open' && ready) {
    recordings.putAway();
    void openFolder(ready.dir);
  }
}

async function openMeeting(dir: unknown): Promise<void> {
  // only what the list or a brief showed, so the window can't have any other folder read or opened
  if (typeof dir !== 'string' || state.phase === 'starting') return;
  if (state.call && dir === session?.dir) return turn('live');
  if (!meetings.some((m) => m.dir === dir) && !calendar.account.has(dir)) return;
  const unfinished = [...writing].find((s) => s.dir === dir);
  if (unfinished) {
    viewing = { dir: unfinished.dir, state: unfinished.state, old: false };
    state.page = 'done';
    state.error = null;
    return show();
  }
  await openFolder(dir);
}
async function openFolder(dir: string): Promise<void> {
  const m = await readMeeting(dir);
  // a recording can have been started meanwhile
  if ((state.phase as AppState['phase']) === 'starting') return;
  if (!m) {
    await refresh();
    turn('past');
    state.error = `This meeting can't be read any more: ${dir}`;
    return show();
  }
  const why = { some: [], none: ['Nothing was heard in this meeting.'], missing: ['The recording broke off before anything was written down. Any sound that was saved is in the folder.'] }[m.text];
  viewing = { dir: m.dir, state: finished(m.startedAt, m.title, m.lines, m.notes, why), old: true };
  if (m.lines.length) minutes.want(m.dir);
  state.page = 'done';
  finder.leave();
  state.error = null;
  show();
}

/**
 * Moves the finished meeting in the window, with all that is in its folder, to the system's trash. Never past it: where there is
 * no trash, nothing is deleted. Says why it could not be done, or null.
 */
async function remove(dir: unknown): Promise<string | null> {
  // only the one that the user is looking at, and not while its text is still being written
  if (!viewing || viewing.dir !== dir || viewing.state.writing) return 'This meeting is not open any more.';
  if (jira.state.sending.length) return 'Jira tickets are being created. Try again when they are done.';
  // its text can be on the way to being written again
  await recordings.letGo(dir);
  const waited = minutes.forget(dir);
  try {
    await letGo(dir);
    await shell.trashItem(dir);
  } catch (e) {
    session?.log(`a meeting could not be moved to the trash: ${(e as Error).message}`);
    if (waited) minutes.add(dir);
    show();
    return `It could not be moved to the ${TRASH[os]}, so nothing was deleted. Close any of its files that are open in another app and try again, or delete its folder yourself.`;
  }
  // its summary can have been asked for meanwhile
  minutes.forget(dir);
  await refresh();
  finder.gone(dir);
  void calendar.account.look();
  // somebody can have gone on to another page meanwhile
  if (viewing?.dir === dir) turn('past');
  return null;
}

/** These lines of the finished meeting in the window get another name, on the disk too */
function correct(which: unknown, name: unknown): void {
  // while lines still come, the transcript is written again and would lose the name
  if (!viewing || viewing.state.writing || !free() || !Array.isArray(which) || !which.length) return;
  const { dir, state: m } = viewing;
  const was = m.lines;
  const lines = [...new Set(which)].filter((i): i is number => Number.isInteger(i) && i >= 0 && i < was.length);
  const to = cleanName(name, settings.name);
  if (!to || lines.length !== which.length) return;
  const from = speakerLabel(was[lines[0]]);
  if (from === to || lines.some((i) => speakerLabel(was[i]) !== from)) return;
  const change: Correction = { from, to, lines, all: was.every((l, i) => speakerLabel(l) !== from || lines.includes(i)) };
  rename(new Map(lines.map((i) => [i, speakerFor(was[i], to)])), (now) => {
    viewing!.dropped = undefined;
    viewing!.last = { change, speakers: new Map(lines.map((i) => [i, was[i].speaker])), kept: false };
    viewing!.last.kept = !minutes.correct(dir, change, was, now);
  });
}
function undo(): void {
  const last = viewing?.last;
  if (!last || !free()) return;
  const { dir, state: m } = viewing!;
  const was = m.lines;
  rename(last.speakers, (now) => {
    viewing!.last = undefined;
    minutes.undo(dir, last.change, was, now);
  });
}
function rename(speakers: Map<number, string | null>, then: (now: Line[]) => void): void {
  const { dir, state: m } = viewing!;
  state.error = null;
  try {
    m.lines = setSpeakers(dir, m.lines, speakers);
    then(m.lines);
    void refresh();
  } catch (e) {
    state.error = `The name could not be saved everywhere in ${dir}: ${(e as Error).message}`;
  }
  show();
}
/** A task is taken off the list of the meeting in the window (off), or put back. text: what it says, because its place can have changed since it was pressed */
function moveTask(at: unknown, text: unknown, off: unknown): void {
  const m = viewing && minutes.show(viewing.dir).meeting;
  // tickets that are being made know their tasks by their places
  if (!viewing || m?.step !== 'done' || typeof off !== 'boolean' || !free() || jira.state.sending.length) return;
  const task = (off ? m.minutes.tasks : (m.minutes.discarded ?? []))[at as number];
  if (!task || task.text !== text) return;
  const ticket = (off && jira.state.tickets[at as number]?.key) || null;
  state.error = null;
  try {
    const all = minutes.move(viewing.dir, at as number, off, viewing.state.lines);
    jira.renumbered();
    // the brief of the next meeting lists open tasks
    void calendar.account.look();
    viewing.dropped = off ? { text: task.text, line: task.line, ticket, kept: !all } : undefined;
  } catch (e) {
    state.error = `The task could not be ${off ? 'discarded' : 'put back'} in ${viewing.dir}: ${(e as Error).message}`;
  }
  show();
}
async function people(): Promise<string[]> {
  if (!viewing) return [];
  const { dir, state: m } = viewing;
  let samples: CallSample[] = [];
  try {
    samples = JSON.parse(await fs.readFile(path.join(dir, 'call-window.json'), 'utf8')) as CallSample[];
  } catch {
    /* only the people who were heard are known then */
  }
  return suggestions(m.lines, othersIn(samples, { myNames: settings.name ? [settings.name] : [] }));
}

ipcMain.handle('correct', (_e, lines: unknown, name: unknown) => correct(lines, name));
/** meeting: when its recording began, because the last words of a note can come after the next one has */
ipcMain.handle('note', (_e, meeting: unknown, ms: unknown, text: unknown) => {
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms < 0 || typeof text !== 'string') return;
  const s = [...writing, session].find((x) => x?.state.startedAt === meeting);
  if (!s) return;
  s.note(ms, text);
  minutes.noted(s.dir);
});
ipcMain.handle('undo', () => undo());
ipcMain.handle('remove', (_e, dir: unknown) => remove(dir));
ipcMain.handle('task', (_e, at: unknown, text: unknown, off: unknown) => moveTask(at, text, off));
ipcMain.handle('people', () => people());
ipcMain.handle('ready', () => {
  void refresh();
  show();
});
ipcMain.handle('bring', (_e, file: unknown) => typeof file === 'string' && file && free() && recordings.bring(file));
ipcMain.handle('recordings', (_e, what: unknown) => recordingsDo(what));
ipcMain.handle('begin', (_e, id: unknown, a: { title?: unknown; startedAt?: unknown; language?: unknown } | null) => {
  if (typeof id !== 'number' || typeof a?.title !== 'string' || !Number.isFinite(a.startedAt)) return;
  recordings.begin(id, { title: a.title.replace(/\s+/g, ' ').trim().slice(0, 200), startedAt: a.startedAt as number, language: languageOf(a.language, app.getLocale()) });
});
ipcMain.handle('setup', () => setup());
ipcMain.handle('start', () => start());
ipcMain.handle('stop', () => stop());
ipcMain.handle('agents', () => agents.look(true));
ipcMain.handle('model', async (_e, tier: unknown, command: unknown) => {
  if (!isTier(tier) && !isAgent(tier)) return;
  if (tier === 'custom') {
    if (typeof command !== 'string' || !command.trim()) return;
    settings.agentCommand = command.trim();
    agents.setCommand(settings.agentCommand);
  }
  await minutes.choose(tier, command === 'ask');
  finder.ready();
});
ipcMain.handle('find', (_e, query: unknown, only: unknown) => typeof query === 'string' && finder.search(query, Array.isArray(only) ? new Set(only) : null));
ipcMain.handle('ask', (_e, question: unknown, about: unknown) => {
  if (typeof question !== 'string') return;
  if (about === 'call' && state.call) finder.ask(question, 'call', session!.dir);
  // asked again when the call is over, it is about the meeting that it became
  else if (about !== 'all' && viewing) finder.ask(question, 'meeting', viewing.dir);
  else finder.ask(question);
});
ipcMain.handle('hush', () => finder.forget());
ipcMain.handle('copy', async () => viewing && clipboard.writeText(await fs.readFile(path.join(viewing.dir, 'minutes.md'), 'utf8')));
ipcMain.handle('speech', (_e, quality: unknown) => {
  if (!isQuality(quality) || state.progress) return;
  const done = speech.choose(quality, state.phase === 'setup').then(spare);
  need();
  return done;
});
ipcMain.handle('open', () => viewing && shell.openPath(viewing.dir));
ipcMain.handle('style', (_e, style: unknown) => isStyle(style) && viewing && !viewing.state.writing && free() && minutes.pick(viewing.dir, style));
ipcMain.handle('again', () => viewing && !viewing.state.writing && free() && minutes.add(viewing.dir));
/** nothing is being recorded, or about to be */
const free = () => state.phase === 'idle' || state.phase === 'setup';
ipcMain.handle('past', () => {
  // a folder can have been renamed or deleted since
  void refresh();
  turn('past');
});
ipcMain.handle('live', () => turn('live'));
ipcMain.handle('settings', () => turn('settings'));
ipcMain.handle('meeting', (_e, dir: unknown) => openMeeting(dir));
ipcMain.handle('home', () => {
  void finder.search('');
  void calendar.account.look();
  turn('home');
});
ipcMain.handle('name', (_e, name: unknown) => {
  if (typeof name !== 'string') return;
  state.name = settings.name = name.trim().slice(0, 100);
  saveSettings();
  assistants.refresh();
});
ipcMain.handle('words', (_e, list: unknown) => {
  if (!Array.isArray(list)) return;
  state.words = settings.words = cleanWords(list);
  saveSettings();
  show();
});
/** the names in the user's own meetings, those met most often first: the list can begin with them */
ipcMain.handle('names', async () => {
  const met = new Map<string, number>();
  for (const m of await history.list(places())) for (const p of m.people) if (p !== 'You' && p !== settings.name && !/^Speaker \d+$/.test(p)) met.set(p, (met.get(p) ?? 0) + 1);
  return [...met].sort((a, b) => b[1] - a[1]).map(([name]) => name);
});
ipcMain.handle('auto', (_e, on: unknown) => {
  if (typeof on !== 'boolean') return;
  state.auto = settings.auto = on;
  saveSettings();
  listen();
  show();
});
ipcMain.handle('login', (_e, on: unknown) => {
  if (typeof on !== 'boolean') return;
  state.error = null;
  try {
    openAtLogin(on);
  } catch (e) {
    state.error = refused = (e as Error).message;
  }
  state.login = opensAtLogin();
  show();
});
ipcMain.handle('language', (_e, language: unknown) => {
  if (state.progress) return show();
  state.language = settings.language = languageOf(language, app.getLocale());
  saveSettings();
  need();
  spare();
  show();
});
ipcMain.handle('guide', () => {
  if (!free()) return;
  state.guide = 'again';
  state.page = 'home';
  viewing = null;
  show();
});
ipcMain.handle('guided', () => {
  state.guide = null;
  settings.setUp = true;
  saveSettings();
  listen();
  show();
});
ipcMain.handle('window', () => {
  raise();
  if (state.call) turn('live');
  if (ending === 'failed') bar?.hide();
  show();
});
ipcMain.handle('bar', () => {
  if (bar?.shown) bar.hide();
  else if (state.phase === 'recording') bar?.show(win);
  show();
});
ipcMain.handle('drag', (_e, x: unknown, y: unknown) => typeof x === 'number' && typeof y === 'number' && bar?.drag({ x: Math.round(x), y: Math.round(y) }));
ipcMain.handle('drop', () => bar?.drop());
ipcMain.handle('over', () => bar?.pointer(true));
ipcMain.handle('out', () => bar?.pointer(false));

// a player asks for a piece in the middle of a file only from a source that streams
protocol.registerSchemesAsPrivileged([{ scheme: 'sound', privileges: { standard: true, secure: true, stream: true } }]);
if (!restartedForX11() && !app.requestSingleInstanceLock()) app.quit();
// when the user logs in, a desktop may bring the app back by itself too
app.on('second-instance', (_e, argv) => byLogin(argv) || raise());
// a click in a Mac's Dock, while the window is out of sight
app.on('activate', () => win && raise());
app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  protocol.handle('sound', (r) => answer(viewing?.dir, r.url, r.headers.get('range')));
  state.language = languageOf(settings.language, app.getLocale());
  need();
  // whoever has the models already used the app before it had a guided setup
  if (settings.setUp === undefined) {
    settings.setUp = state.phase === 'idle';
    saveSettings();
  }
  if (!settings.setUp) state.guide = 'first';
  spare();
  followMove();
  state.login = opensAtLogin();
  if (os === 'linux') allowNames(exe('opendebrief-callwindow'));
  bar = new Bar(
    root,
    settings.bar,
    (spot) => {
      settings.bar = spot;
      saveSettings();
    },
    wayland,
  );
  // out of the way, unless there is something to do first: without its models the app can't record
  const quiet = openedAtLogin() && state.phase !== 'setup' && !state.guide;
  win = new BrowserWindow({
    show: !quiet,
    width: 1080,
    height: 740,
    minWidth: 480,
    minHeight: 420,
    title: 'OpenDebrief',
    ...(os === 'linux' ? { icon: path.join(root, 'ui', 'icon.png') } : {}),
    autoHideMenuBar: true,
    backgroundColor: '#0d1020',
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 14, y: 13 },
    titleBarOverlay: { color: '#0d1020', symbolColor: '#aab1cf', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  // on a Mac it stays in the Dock, as an app without a window
  if (quiet && os !== 'mac') win.minimize();
  // it can have been changed in the system's own settings meanwhile
  win.on('focus', () => {
    const on = opensAtLogin();
    if (on === state.login) return;
    state.login = on;
    if (state.error === refused) state.error = null;
    show();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    // the recording is finished and all its text saved first, out of sight
    if (state.phase !== 'recording' && state.phase !== 'stopping' && !writing.size && !recordings.busy) return;
    e.preventDefault();
    if (closing) return;
    closing = true;
    void finish();
  });
  // the app ends with this window; the floating recorder must not keep it running
  win.on('closed', () => {
    bar?.destroy();
    recordings.close();
    calendar.close();
  });
  void win.loadFile(path.join(root, 'ui', 'index.html'));
  // meetings that were still waiting when the app was closed
  minutes.next();
  listen();
  void calendar.account.start();
});
app.on('window-all-closed', () => {
  calls.turn(false);
  loaded.close();
  minutes.close();
  finder.close();
  app.quit();
});
