// One recording: the recorder, the call window reader, the echo canceller and the speech engine together, and the
// files they leave. Nothing here talks to the network.

import { appendFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import * as path from 'node:path';
import { aec3, loadAec3 } from '../audio/aec3';
import { createEchoCancel } from '../audio/aec';
import { CALL_APPS, NameTracker, type CallState, type WatchLine } from '../names/tracker';
import { markdown, Transcript } from '../transcript';
import type { Language } from '../languages';
import { withNote, type Note } from '../notes';
import type { FromEngine, FromVoices, Line, Track } from '../types';
import type { Engine, User, VoicesProcess } from './engineProcess';
import { meetingFolder, replaceFile } from './folder';
import { saveNotes } from './notes';
import { micApps, startRecorder, watchCall, type Recorder } from './helpers';
import { NO_MIC, NO_SOUND } from './system';

export interface SessionState {
  /** the meeting's title in the call app */
  title: string | null;
  lines: Line[];
  /** what is being said now, cut where the speaker changes */
  live: Record<Track, Line[]>;
  level: Record<Track, number>;
  call: CallState;
  mic: string | null;
  /** the speech model has begun on this meeting; until then the sound waits for it */
  ready: boolean;
  /** how much of the sound is not written down yet */
  behindMs: number;
  /** the quicker speech model took over in this call */
  lighter: boolean;
  /** the recording is over, and the rest of its text is still being written */
  writing: boolean;
  warnings: string[];
  startedAt: number;
  /** what the user jotted down */
  notes: Note[];
}

/** An old meeting, as the window shows a finished one */
export const finished = (startedAt: number, title: string | null, lines: Line[], notes: Note[], warnings: string[]): SessionState => ({
  title,
  lines,
  live: { me: [], them: [] },
  level: { me: 0, them: 0 },
  call: { app: null, people: 0, talking: [], error: null },
  mic: null,
  ready: true,
  behindMs: 0,
  lighter: false,
  writing: false,
  warnings,
  startedAt,
  notes,
});

const WARNINGS: Record<string, string> = {
  'no-system-audio': NO_SOUND,
  'no-mic': NO_MIC,
  'mic-gone': 'The microphone was unplugged. Another one is used if there is one.',
};

export const stamp = (d: Date) => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
};

export class Session {
  readonly dir: string;
  readonly state: SessionState;
  private readonly text: Transcript;
  private readonly names: NameTracker;
  private recorder?: Recorder;
  private watch?: { ids: string; stop(): void };
  private poll?: NodeJS.Timeout;
  private stopped = false;
  /** how hard the speech model worked, for the log */
  private speed?: { audioSec: number; decodeSec: number; behindMs: number };
  /** meeting time up to which sound was given to the speech model */
  private heardMs = 0;
  private readonly atEngine: User<FromEngine> = {
    message: (m) => this.fromEngine(m),
    exit: () => {
      this.state.ready = true;
      this.state.behindMs = 0;
      this.warn(this.stopped ? 'The speech engine stopped before everything was written down. The sound is saved in full.' : 'The speech engine stopped. The sound is still being recorded, but there is no more live text.');
    },
  };
  private readonly atVoices: User<FromVoices> = { message: (m) => this.fromVoices(m), exit: () => this.noVoices('it stopped') };
  private readonly date: string;
  private readonly echo;
  /** the quicker speech model took over, because this computer can't keep up with the other one */
  slower?: () => void;
  /** also gets what tells when the call is over, see src/main/calls.ts */
  follow?: { reading(l: WatchLine, ids: readonly string[]): void; level(me: number, them: number): void };

  constructor(
    places: readonly string[],
    private readonly bin: { audio: string; callWindow: string },
    private readonly engine: Engine,
    /** null: the voice model isn't here, and unnamed people stay together */
    private readonly voices: VoicesProcess | null,
    myNames: string[],
    private readonly language: Language,
    private readonly model: string,
    private readonly changed: () => void,
    private readonly died: (why: string) => void,
  ) {
    const now = new Date();
    this.date = stamp(now);
    const { dir, blocked } = meetingFolder(places, stamp(now));
    this.dir = dir;
    this.text = new Transcript(myNames);
    this.names = new NameTracker(() => myNames, (s) => this.log(s));
    this.state = { title: null, lines: [], live: { me: [], them: [] }, level: { me: 0, them: 0 }, call: this.names.state, mic: null, ready: false, behindMs: 0, lighter: false, writing: false, warnings: [], startedAt: now.getTime(), notes: [] };
    if (blocked) {
      this.log(`could not save in ${blocked}`);
      this.warn(`OpenDebrief wasn't allowed to save in ${blocked}, so this meeting is saved in ${dir}.`);
    }
    this.echo = createEchoCancel({ make: aec3, out: (track, ms, samples) => {
      this.engine.send({ t: 'audio', track, ms, samples, sentAt: Date.now() });
      this.heardMs = Math.max(this.heardMs, ms + samples.length / 16);
      this.voices?.send(track === 'them' ? { t: 'audio', ms, samples } : { t: 'idle', ms: ms + samples.length / 16 });
    } });
  }

  async start(): Promise<void> {
    await loadAec3();
    this.recorder = startRecorder(this.bin.audio, this.dir, {
      event: (e) => {
        if (e.t === 'pcm') {
          this.names.heard(e.ms + e.samples.length / 16);
          this.echo.push(e.track, e.ms, e.samples);
        } else if (e.t === 'level') {
          this.state.level = { me: e.me, them: e.them };
          this.follow?.level(e.me, e.them);
          this.changed();
        } else if (e.t === 'mic') {
          this.state.mic = e.name;
        } else {
          this.log(`recorder warning: ${e.code}`);
          if (WARNINGS[e.code]) this.warn(WARNINGS[e.code]);
        }
      },
      log: (s) => this.log(s),
      died: (why) => this.died(`The recorder stopped: ${why}`),
    });
    // its sound comes later than this, and waits if a model is still loading
    this.engine.use(this.atEngine);
    void this.engine.load().then(() => this.log('speech model ready'), () => {});
    this.log(`spoken language: ${this.language}, speech model: ${this.model}`);
    this.log(`computer: ${cpus()[0]?.model.trim() ?? 'unknown processor'}, ${cpus().length} threads, ${Math.round(totalmem() / 2 ** 30)} GB of memory`);
    this.engine.send({ t: 'begin', language: this.language });
    if (this.voices) {
      this.voices.use(this.atVoices);
      this.voices.send({ t: 'begin' });
      void this.voices.load().then(() => this.log('voice model ready'), () => {});
    }
    void this.findCall();
    this.poll = setInterval(() => void this.findCall(), 3000);
  }

  /** Only the app that has the microphone is read, so a chat window left open elsewhere never gives names. */
  private async findCall(): Promise<void> {
    const onMic = (await micApps(this.bin.callWindow)).filter((id) => CALL_APPS[id]);
    if (this.stopped) return;
    // several can hold it (a browser and Teams): the call apps come before the browsers
    const rank = (id: string) => (CALL_APPS[id].kind === 'meet' ? 1 : 0);
    const ids = onMic.sort((a, b) => rank(a) - rank(b));
    const key = ids.join(' ');
    // a call app lets go of the microphone when you mute in some of them: keep reading the last one
    if (!ids.length || key === this.watch?.ids) return;
    this.log(`call app on the microphone: ${key}`);
    this.watch?.stop();
    this.watch = {
      ids: key,
      ...watchCall(this.bin.callWindow, ids, {
        reading: (l: WatchLine) => {
          this.names.reading(l);
          this.state.call = this.names.state;
          this.state.title = this.names.title;
          this.follow?.reading(l, ids);
          this.changed();
        },
        log: (s) => this.log(s),
      }),
    };
  }

  private fromEngine(m: FromEngine): void {
    if (m.t === 'partial') this.state.live[m.heard.track] = this.text.live(m.heard, this.names.timeline());
    else if (m.t === 'final') {
      this.text.add(m.heard);
      this.write();
    } else if (m.t === 'speed') {
      const behindMs = Math.max(0, this.heardMs - m.ms);
      this.state.ready = true;
      this.state.behindMs = behindMs;
      this.speed = { audioSec: m.audioSec, decodeSec: m.decodeSec, behindMs: Math.max(behindMs, this.speed?.behindMs ?? 0) };
    } else if (m.t === 'switched') {
      this.state.lighter = true;
      this.log(`the text was ${Math.round(m.lateMs / 1000)} s late, so the light speech model writes from here on (loaded in ${m.loadMs} ms)`);
      this.warn("This computer couldn't keep up with the most accurate speech model. OpenDebrief now uses the light one, also for your next calls. You can change that in Settings.");
      this.slower?.();
    } else if (m.t === 'error') {
      this.log(`speech engine: ${m.message}`);
      this.warn(`The speech engine had a problem: ${m.message}`);
    }
    this.changed();
  }

  private fromVoices(m: FromVoices): void {
    if (m.t === 'voices') {
      this.text.voices.add(m.block);
      // the text usually comes first: its lines get their speaker now. The files follow with the next line
      this.state.lines = this.text.lines(this.names.timeline());
      this.changed();
    } else if (m.t === 'error') this.noVoices(m.message);
    else if (m.t === 'ended' && m.breaks?.length) this.log(`short breaks in the call's sound, at these seconds: ${m.breaks.join(' ')}`);
  }

  private noVoices(why: string): void {
    this.log(`voice model: ${why}`);
    this.warn("Voices can't be told apart in this meeting from here on. The text goes on.");
  }

  /**
   * Ends the recording. Resolves once the sound is saved, with `written`: that resolves when all the text is there too, which
   * takes long on a computer that couldn't keep up, or when the models were still working on the call before.
   */
  async stop(): Promise<{ written: Promise<void> }> {
    this.stopped = true;
    clearInterval(this.poll);
    await this.recorder?.stop();
    this.watch?.stop();
    this.echo.close();
    this.state.level = { me: 0, them: 0 };
    this.state.writing = true;
    return { written: Promise.all([this.engine.end(this.atEngine, { t: 'end' }), this.voices?.end(this.atVoices, { t: 'end' })]).then(() => this.wrote()) };
  }

  /** Saved while it is being typed, so that a call that ends in the middle of a note loses none of it. */
  note(ms: number, text: string): void {
    this.state.notes = withNote(this.state.notes, ms, text);
    try {
      saveNotes(this.dir, this.state.notes);
    } catch (e) {
      this.warn(`Could not save your notes: ${(e as Error).message}`);
    }
    this.changed();
  }

  private wrote(): void {
    this.state.writing = false;
    this.state.behindMs = 0;
    this.state.live = { me: [], them: [] };
    this.write(true);
    const them = this.state.lines.filter((l) => l.track === 'them');
    this.log(`done: ${this.state.lines.length} lines, ${them.filter((l) => l.speaker).length} of ${them.length} from the other side named, ${new Set(them.map((l) => l.voice).filter(Boolean)).size} other voices told apart`);
    if (this.speed) this.log(`speech to text: ${this.speed.decodeSec.toFixed(1)} s of work for ${this.speed.audioSec.toFixed(1)} s of talking, at most ${Math.round(this.speed.behindMs)} ms behind`);
    this.changed();
  }

  /** The files are written again after each line. */
  private write(done = false): void {
    const samples = this.names.timeline();
    this.state.lines = this.text.lines(samples, done);
    const called = this.state.title;
    this.save('transcript.md', markdown(called ? `${called} (${this.date})` : `Meeting ${this.date}`, this.state.lines));
    this.save('transcript.json', JSON.stringify({ callTitle: called, startedAt: new Date(this.state.startedAt).toISOString(), lines: this.state.lines }, null, 2));
    if (done) this.save('call-window.json', JSON.stringify(samples));
  }

  private save(name: string, text: string): void {
    try {
      replaceFile(path.join(this.dir, name), text);
    } catch (e) {
      this.warn(`Could not save ${name}: ${(e as Error).message}`);
    }
  }

  private warn(text: string): void {
    if (this.state.warnings.includes(text)) return;
    this.state.warnings.push(text);
    this.changed();
  }

  log(text: string): void {
    try {
      appendFileSync(path.join(this.dir, 'log.txt'), `${new Date().toISOString()} ${text}\n`);
    } catch {
      /* the log is never worth failing a recording for */
    }
  }
}
