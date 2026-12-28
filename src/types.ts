import type { Language } from './languages';

/** me: the microphone. them: everything the computer plays, which is the other side of the call. */
export type Track = 'me' | 'them';

/** One word (with its leading space, if it has one) and when it was said, in meeting time */
export interface Word {
  text: string;
  ms: number;
}

/** What the speech engine heard between two pauses on one track */
export interface Heard {
  track: Track;
  startMs: number;
  endMs: number;
  words: Word[];
}

/** Which voices the other side's sound had from meeting time ms on: one byte per 10 ms, bit i set while voice i speaks */
export interface VoiceBlock {
  ms: number;
  voices: Uint8Array;
}

/** One line of the transcript. speaker is null while nobody could be named; voice then numbers whose voice it was, from 1. On the microphone's track it is null for you, and a name only if the user says that somebody else spoke there. "You" on the other track is the user's own correction too. */
export interface Line {
  track: Track;
  startMs: number;
  endMs: number;
  speaker: string | null;
  voice?: number;
  text: string;
}

/** A speech model on the disk. features: how finely it wants the sound's pitch split. lateMs: how much later than Nemotron 3.5 it says a word was spoken */
export interface SpeechFiles {
  encoder: string;
  decoder: string;
  joiner: string;
  tokens: string;
  features: number;
  lateMs: number;
}

export type ToEngine =
  /** words: the user's own, see src/words.ts */
  | { t: 'load'; speech: SpeechFiles; /** a quicker model, used from the moment the first one can't keep up with a call. Its files may come later */ spare?: SpeechFiles; vad: string; threads: number; words: string[] }
  | { t: 'begin'; language: Language }
  /** tell: say so with 'speed' once this is worked off. sentAt: the clock time, for live sound only: how late the text is shows in it */
  | { t: 'audio'; track: Track; ms: number; samples: Float32Array; tell?: boolean; sentAt?: number }
  | { t: 'end' };

export type FromEngine =
  | { t: 'loaded'; ms: number }
  | { t: 'partial'; heard: Heard }
  | { t: 'final'; heard: Heard }
  /** ms: meeting time up to which the sound was worked off */
  | { t: 'speed'; audioSec: number; decodeSec: number; ms: number }
  /** from here on the quicker model writes. lateMs: how late the text was */
  | { t: 'switched'; lateMs: number; loadMs: number }
  | { t: 'ended' }
  | { t: 'error'; message: string };

export type ToVoices =
  | { t: 'load'; model: string; threads: number }
  | { t: 'begin' }
  /** tell: say so with 'heard' once this is worked off */
  | { t: 'audio'; ms: number; samples: Float32Array; tell?: boolean }
  /** the call has reached this time, whether or not the computer plays anything */
  | { t: 'idle'; ms: number }
  | { t: 'end' };

export type FromVoices = { t: 'loaded' } | { t: 'voices'; block: VoiceBlock } | { t: 'heard'; ms: number } | { t: 'ended'; /** seconds at which the call's sound had short breaks */ breaks?: number[] } | { t: 'error'; message: string };
