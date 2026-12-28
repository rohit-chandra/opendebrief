// The speech models: two for English, to choose from, and one for every other language.

import * as path from 'node:path';
import type { Language } from '../languages';
import type { SpeechFiles } from '../types';
import { hasSpeech, type Archive } from './install';

const ASR = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-';
const INT8 = { encoder: 'encoder.int8.onnx', decoder: 'decoder.int8.onnx', joiner: 'joiner.int8.onnx', tokens: 'tokens.txt' };

export type Quality = 'best' | 'light';
export interface SpeechModel extends Archive {
  name: string;
  names: typeof INT8;
  features: number;
  /** measured on the same call: how much later than MANY it says a word was spoken. src/transcript.ts allows for MANY's own delay */
  lateMs: number;
}
const model = (m: Omit<SpeechModel, 'what' | 'files'>): SpeechModel => ({ ...m, what: 'speech', files: Object.values(m.names) });

export const ENGLISH: Record<Quality, SpeechModel & { about: string }> = {
  best: {
    ...model({
      name: 'Nemotron Speech Streaming',
      folder: 'nemotron-en',
      url: `${ASR}nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25.tar.bz2`,
      bytes: 463_945_051,
      sha256: '78e2b79fcf7271553a74402a76b771b09ea40117a39566a79f52235b23db6358',
      names: INT8,
      features: 128,
      lateMs: -80,
    }),
    about: 'Fewest mistakes overall in our tests, and the better one with Indian accents. For most computers.',
  },
  light: {
    ...model({
      name: 'X-ASR',
      folder: 'x-asr',
      url: `${ASR}x-asr-960ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2`,
      bytes: 133_895_831,
      sha256: '0a92b798bd6801c333c7ce8aebf5ba769bfe7f3f3511699a67837b2288428603',
      names: { ...INT8, decoder: 'decoder.onnx' },
      features: 80,
      lateMs: 360,
    }),
    about: 'Needs about a seventh of the processor time and less than half of the memory. For older or busy computers.',
  },
};
/** for the other languages, and for finding out which one is spoken */
export const MANY: SpeechModel = model({
  name: 'Nemotron 3.5',
  folder: 'nemotron-3.5',
  url: `${ASR}nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11.tar.bz2`,
  bytes: 475_271_763,
  sha256: 'c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a',
  names: INT8,
  features: 128,
  lateMs: 0,
});

export const isQuality = (q: unknown): q is Quality => q === 'best' || q === 'light';
/** the model that this language should get */
export const speechFor = (language: Language, quality: Quality): SpeechModel => (language === 'en' ? ENGLISH[quality] : MANY);
/** The one to record with now. English can do with any that is here, so that nobody has to wait for a download to record. */
export function usable(root: string, language: Language, quality: Quality): SpeechModel | undefined {
  const others = language === 'en' ? [ENGLISH.best, ENGLISH.light, MANY] : [];
  return [speechFor(language, quality), ...others].find((m) => hasSpeech(root, m));
}
/** The quicker one that takes over when this one can't keep up with a call. There is none for the other languages. */
export const spareOf = (language: Language, m: SpeechModel): SpeechModel | undefined => (language === 'en' && m !== ENGLISH.light ? ENGLISH.light : undefined);
export function filesOf(root: string, m: SpeechModel): SpeechFiles {
  const at = (name: string) => path.join(root, m.folder, name);
  return { encoder: at(m.names.encoder), decoder: at(m.names.decoder), joiner: at(m.names.joiner), tokens: at(m.names.tokens), features: m.features, lateMs: m.lateMs };
}
