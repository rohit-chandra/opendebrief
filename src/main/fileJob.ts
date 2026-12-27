// One recording from files to lines: read piece by piece, through the same echo canceller, models and rules as a call. It gives way
// whenever the computer is needed for something else.

import { aec3, loadAec3 } from '../audio/aec3';
import { createEchoCancel } from '../audio/aec';
import type { CallSample } from '../names/attribute';
import { join } from '../engine/trackText';
import type { Language } from '../languages';
import { Transcript } from '../transcript';
import type { FromEngine, FromVoices, Line, Track } from '../types';
import type { Engine, User, VoicesProcess } from './engineProcess';
import { readSound, type Reading } from './reader';

/** sound given to the models before they are done with what they have: enough to keep them busy, little enough to stop soon */
const AHEAD_MS = 10_000;
const LOOK_MS = 200;
/** a model that has something to do and says nothing for this long is stuck */
const STUCK_MS = 120_000;

export interface FileJob {
  files: Partial<Record<Track, string>>;
  /** the file that gets the sound, when it isn't in a meeting's folder yet */
  keep?: string;
  language: Language;
  myNames: string[];
  samples: CallSample[];
  engine: Engine;
  voices: VoicesProcess | null;
  /** whether the computer has time for this now */
  free(): boolean;
  progress(p: { part: number; leftMs: number | null; paused: boolean; words: string }): void;
  log(s: string): void;
}

export class NoSound extends Error {}

export function writeDown(o: FileJob): { done: Promise<{ lines: Line[]; seconds: number }>; stop(): void } {
  let reading: Reading | undefined;
  let stopped = false;
  const run = async () => {
    await loadAec3();
    const tracks = (['them', 'me'] as const).filter((t) => o.files[t]);
    const text = new Transcript(o.myNames);
    let seconds = 0;
    let given = 0;
    let engineAt = 0;
    let voicesAt = 0;
    let voices = tracks.includes('them') ? o.voices : null;
    let failed: string | null = null;
    let over = false;
    let quietMs = 0;
    let words = '';
    // what is left is reckoned from the time it worked, not from the time it waited
    let workedMs = 0;
    const at = () => Math.min(engineAt, voices ? voicesAt : Infinity);
    const tell = (paused: boolean) => {
      const done = at();
      o.progress({ part: seconds ? Math.min(1, done / 1000 / seconds) : 0, leftMs: workedMs > 8000 && done > 0 ? (workedMs / done) * (seconds * 1000 - done) : null, paused, words });
    };
    const atEngine: User<FromEngine> = {
      message: (m) => {
        quietMs = 0;
        if (m.t === 'speed') engineAt = Math.max(engineAt, m.ms);
        else if (m.t === 'final') {
          text.add(m.heard);
          words = join(m.heard.words);
        } else if (m.t === 'error') failed ??= m.message;
      },
      exit: () => {
        if (!over) failed ??= 'The speech engine stopped.';
      },
    };
    const noVoices = (why: string) => {
      if (voices && !over) o.log(`voice model: ${why}`);
      voices = null;
    };
    const atVoices: User<FromVoices> = {
      message: (m) => {
        quietMs = 0;
        if (m.t === 'voices') text.voices.add(m.block);
        else if (m.t === 'heard') voicesAt = Math.max(voicesAt, m.ms);
        else if (m.t === 'error') noVoices(m.message);
      },
      exit: () => noVoices('it stopped'),
    };
    const wait = () => new Promise((r) => setTimeout(r, LOOK_MS));
    /** until the models want more, and the computer has time */
    const turn = async () => {
      quietMs = 0;
      for (;;) {
        if (stopped) throw new Error('stopped');
        if (failed) throw new Error(failed);
        const paused = !o.free();
        tell(paused);
        if (!paused && given - at() < AHEAD_MS) return;
        const t = Date.now();
        await wait();
        if (paused) continue;
        // a computer that was asleep has a clock that jumps
        workedMs += Math.min(Date.now() - t, 2000);
        if ((quietMs += LOOK_MS) > STUCK_MS) throw new Error('The speech engine does not answer any more.');
      }
    };

    // not before the computer has time: loading the models takes a lot of it
    while (!o.free()) {
      if (stopped) throw new Error('stopped');
      tell(true);
      await wait();
    }
    const speech = o.engine.load();
    speech.catch(() => {});
    voices?.load(speech).catch(() => {});
    o.engine.use(atEngine);
    o.engine.send({ t: 'begin', language: o.language });
    voices?.use(atVoices);
    voices?.send({ t: 'begin' });
    const echo = createEchoCancel({
      make: aec3,
      out: (track, ms, samples) => {
        o.engine.send({ t: 'audio', track, ms, samples, tell: true });
        if (track === 'them') voices?.send({ t: 'audio', ms, samples, tell: true });
      },
    });
    const ends = new Map<number, number>();
    let last = Date.now();
    let heard: number[] = [];
    /** why it was ended from here: the reader would only pass on that it was */
    let why: Error | undefined;
    reading = readSound(tracks.map((t) => o.files[t]!), {
      keep: o.keep,
      opened: (files, s) => {
        heard = files;
        seconds = s;
      },
      sound: async (file, ms, samples) => {
        const end = ms + samples.length / 16;
        echo.push(tracks[file], ms, samples);
        ends.set(file, end);
        given = Math.max(given, end);
        // a call's side that is shorter than the microphone's is over, and its voices with it
        if (voices && tracks[file] === 'me' && end > (ends.get(0) ?? 0) + 5000) voicesAt = Infinity;
        workedMs += Math.min(Date.now() - last, 2000);
        try {
          await turn();
        } catch (e) {
          why = e as Error;
          return reading?.stop();
        }
        last = Date.now();
      },
    });
    try {
      await reading.done.catch((e: unknown) => {
        throw why ?? e;
      });
      if (!heard.length) throw new NoSound();
      echo.close();
      await Promise.all([o.engine.end(atEngine, { t: 'end' }), voices?.end(atVoices, { t: 'end' })]);
      if (failed) throw new Error(failed);
      return { lines: text.lines(o.samples, true), seconds };
    } finally {
      over = true;
    }
  };
  const done = run();
  return {
    done,
    stop: () => {
      stopped = true;
      reading?.stop();
    },
  };
}
