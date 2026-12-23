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

/** One line of the transcript. speaker is null while nobody could be named. */
export interface Line {
  track: Track;
  startMs: number;
  endMs: number;
  speaker: string | null;
  text: string;
}

export type ToEngine =
  | { t: 'load'; modelDir: string; vad: string; threads: number }
  | { t: 'begin' }
  | { t: 'audio'; track: Track; ms: number; samples: Float32Array }
  | { t: 'end' };

export type FromEngine =
  | { t: 'loaded'; ms: number }
  | { t: 'partial'; track: Track; text: string }
  | { t: 'final'; heard: Heard }
  | { t: 'speed'; audioSec: number; decodeSec: number; behindMs: number }
  | { t: 'ended' }
  | { t: 'error'; message: string };
