// The speech engine, in its own process: decoding blocks its thread, and a crash in native code must not end the
// recording. One model is loaded once and serves both tracks, each with its own stream.

import { existsSync, readFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import type { Language } from '../languages';
import type { FromEngine, SpeechFiles, ToEngine, Track } from '../types';
import { expected, readPieces, speller } from '../words';
import { Pace } from './pace';
import { RATE, TrackText, type StreamLike, type VadLike } from './trackText';

interface OnlineStream {
  acceptWaveform(o: { sampleRate: number; samples: Float32Array }): void;
  setOption(k: string, v: string): void;
}
interface Recognizer {
  createStream(): OnlineStream;
  isReady(s: OnlineStream): boolean;
  decode(s: OnlineStream): void;
  getResult(s: OnlineStream): { tokens: string[]; timestamps: number[] };
}

// The call and its recording come first. Loading a model and catching up take all of a slow computer, and a sound that breaks up
// can't be repaired later, while text can wait
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);

setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc') as () => void;

const send = (m: FromEngine) => process.send?.(m);
/** How much more likely each piece of the user's words gets. In real calls 2 found most names; 3 found a few more, but also wrote names nobody had said */
const EXPECT = 2;

let tracks: Record<Track, TrackText> | undefined;
let language: Language = 'auto';
let audioSec = 0;
let decodeSec = 0;
let told = 0;

type Load = Extract<ToEngine, { t: 'load' }>;
interface Sherpa {
  OnlineRecognizer: new (c: unknown) => Recognizer;
  Vad: new (c: unknown, sec: number) => VadLike;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sherpa = () => require('sherpa-onnx-node') as Sherpa;

/** the model that writes now, and how late it says a word was spoken */
let writer: { rec: Recognizer; lateMs: number };
/** what to do when it can't keep up; once, and only for calls */
let spare: { files: SpeechFiles; load: Load } | undefined;
const pace = new Pace();

function open(m: Load, speech: SpeechFiles): typeof writer {
  const { features, lateMs, tokens, ...transducer } = speech;
  // only a search along several paths can look out for words. Without a list the simple one stays
  const hotwords = m.words.length ? Buffer.from(expected(m.words, readPieces(readFileSync(tokens, 'utf8')))) : Buffer.alloc(0);
  const looking = hotwords.length ? { decodingMethod: 'modified_beam_search', maxActivePaths: 4, hotwordsBuf: hotwords.toString(), hotwordsBufSize: hotwords.length, hotwordsScore: EXPECT } : { decodingMethod: 'greedy_search' };
  const rec = new (sherpa().OnlineRecognizer)({
    featConfig: { sampleRate: RATE, featureDim: features },
    modelConfig: {
      transducer,
      tokens,
      numThreads: m.threads,
      provider: 'cpu',
      debug: 0,
      // the words come in the model's own pieces, so nothing has to be cut up; it only has to be told some way of cutting
      ...(hotwords.length ? { modelingUnit: 'cjkchar' } : {}),
    },
    ...looking,
  });
  return { rec, lateMs };
}

/** The live text is too late: the quicker model takes over in the middle of the call, if it is on the disk by now. */
function takeOver(lateMs: number): void {
  if (!spare) return;
  const { files, load: m } = spare;
  if (![files.encoder, files.decoder, files.joiner, files.tokens].every((f) => existsSync(f))) return;
  // whether it works or not, it is tried once
  spare = undefined;
  const t0 = Date.now();
  writer = open(m, files);
  tracks!.me.restart();
  tracks!.them.restart();
  send({ t: 'switched', lateMs, loadMs: Date.now() - t0 });
}

function load(m: Load): void {
  const spell = speller(m.words);
  writer = open(m, m.speech);
  if (m.spare) spare = { files: m.spare, load: m };
  const make = (track: Track): TrackText => {
    // a new stream for each run: a reset one keeps the sound that did not fill a whole step, and would report every word of
    // the next run up to half a second late
    const fresh = () => {
      by = writer;
      const made = by.rec.createStream();
      made.setOption('language', language);
      return made;
    };
    let by = writer;
    let s = fresh();
    const stream: StreamLike = {
      accept(samples) {
        s.acceptWaveform({ sampleRate: RATE, samples });
        while (by.rec.isReady(s)) by.rec.decode(s);
      },
      result: () => {
        const { tokens, timestamps } = by.rec.getResult(s);
        return { tokens, timestamps: timestamps.map((t) => t - by.lateMs / 1000) };
      },
      reset: () => {
        s = fresh();
        // 8 MB of the old one are outside JavaScript's memory, so left alone it would think there is nothing worth collecting
        collect();
      },
    };
    // a low threshold: people far from their microphone are quiet, and a wrong guess only costs the model some time
    const vad = new (sherpa().Vad)(
      { sileroVad: { model: m.vad, threshold: 0.2, minSpeechDuration: 0.25, minSilenceDuration: 0.3, maxSpeechDuration: 20, windowSize: 512 }, sampleRate: RATE, debug: false, numThreads: 1 },
      60,
    );
    return new TrackText(track, vad, stream, { partial: (h) => send({ t: 'partial', heard: { ...h, words: spell(h.words) } }), final: (h) => send({ t: 'final', heard: { ...h, words: spell(h.words) } }) });
  };
  tracks = { me: make('me'), them: make('them') };
}

process.on('message', (m: ToEngine) => {
  try {
    if (m.t === 'load') {
      const t0 = Date.now();
      load(m);
      send({ t: 'loaded', ms: Date.now() - t0 });
      return;
    }
    if (!tracks) throw new Error('The speech model is not loaded.');
    if (m.t === 'begin') {
      language = m.language;
      tracks.me.begin();
      tracks.them.begin();
      audioSec = decodeSec = told = 0;
      pace.reset();
    } else if (m.t === 'audio') {
      const end = m.ms + (m.samples.length / RATE) * 1000;
      const t0 = performance.now();
      audioSec += tracks[m.track].push(m.ms, m.samples);
      tracks[m.track === 'me' ? 'them' : 'me'].idle(end);
      decodeSec += (performance.now() - t0) / 1000;
      if (m.tell || Date.now() - told > 2000) {
        told = Date.now();
        send({ t: 'speed', audioSec, decodeSec, ms: end });
      }
      const lateMs = Date.now() - (m.sentAt ?? Date.now());
      if (spare && pace.tooSlow(Date.now(), lateMs, end)) takeOver(lateMs);
    } else if (m.t === 'end') {
      tracks.me.finish();
      tracks.them.finish();
      send({ t: 'ended' });
    }
  } catch (e) {
    send({ t: 'error', message: e instanceof Error ? e.message : String(e) });
    if (m.t === 'end') send({ t: 'ended' });
  }
});
process.on('disconnect', () => process.exit(0));
