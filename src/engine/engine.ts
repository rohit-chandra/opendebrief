// The speech engine, in its own process: decoding blocks its thread, and a crash in native code must not end the
// recording. One model is loaded once and serves both tracks, each with its own stream.

import * as path from 'node:path';
import type { FromEngine, ToEngine, Track } from '../types';
import { RATE, TrackText, type StreamLike, type VadLike } from './trackText';

interface OnlineStream {
  acceptWaveform(o: { sampleRate: number; samples: Float32Array }): void;
  setOption(k: string, v: string): void;
}
interface Recognizer {
  createStream(): OnlineStream;
  isReady(s: OnlineStream): boolean;
  decode(s: OnlineStream): void;
  reset(s: OnlineStream): void;
  getResult(s: OnlineStream): { tokens: string[]; timestamps: number[] };
}

const send = (m: FromEngine) => process.send?.(m);
let tracks: Record<Track, TrackText> | undefined;
let streams: OnlineStream[] = [];
/** when the audio now being worked on should have been done by, to say how far behind the text is */
let first: { wall: number; ms: number } | undefined;
let audioSec = 0;
let decodeSec = 0;
let told = 0;

function load(m: Extract<ToEngine, { t: 'load' }>): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sherpa = require('sherpa-onnx-node') as { OnlineRecognizer: new (c: unknown) => Recognizer; Vad: new (c: unknown, sec: number) => VadLike };
  const file = (name: string) => path.join(m.modelDir, name);
  const rec = new sherpa.OnlineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 128 },
    modelConfig: {
      transducer: { encoder: file('encoder.int8.onnx'), decoder: file('decoder.int8.onnx'), joiner: file('joiner.int8.onnx') },
      tokens: file('tokens.txt'),
      numThreads: m.threads,
      provider: 'cpu',
      debug: 0,
    },
    decodingMethod: 'greedy_search',
  });
  const make = (track: Track): TrackText => {
    const s = rec.createStream();
    streams.push(s);
    const stream: StreamLike = {
      accept(samples) {
        s.acceptWaveform({ sampleRate: RATE, samples });
        while (rec.isReady(s)) rec.decode(s);
      },
      result: () => rec.getResult(s),
      reset: () => rec.reset(s),
    };
    // a low threshold: people far from their microphone are quiet, and a wrong guess only costs the model some time
    const vad = new sherpa.Vad(
      { sileroVad: { model: m.vad, threshold: 0.2, minSpeechDuration: 0.25, minSilenceDuration: 0.3, maxSpeechDuration: 20, windowSize: 512 }, sampleRate: RATE, debug: false, numThreads: 1 },
      60,
    );
    return new TrackText(track, vad, stream, { partial: (heard) => send({ t: 'partial', heard }), final: (heard) => send({ t: 'final', heard }) });
  };
  streams = [];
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
      for (const s of streams) s.setOption('language', m.language);
      first = undefined;
      audioSec = decodeSec = told = 0;
    } else if (m.t === 'audio') {
      const end = m.ms + (m.samples.length / RATE) * 1000;
      const t0 = performance.now();
      audioSec += tracks[m.track].push(m.ms, m.samples);
      tracks[m.track === 'me' ? 'them' : 'me'].idle(end);
      decodeSec += (performance.now() - t0) / 1000;
      const lead = Date.now() - end;
      if (!first || lead < first.wall - first.ms) first = { wall: Date.now(), ms: end };
      if (Date.now() - told > 2000) {
        told = Date.now();
        send({ t: 'speed', audioSec, decodeSec, behindMs: Math.max(0, lead - (first.wall - first.ms)) });
      }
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
