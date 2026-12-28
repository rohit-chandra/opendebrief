// The speech and voice models in memory: loaded for a recording, and let go when none has come for a while.

import type { SpeechModel } from '../model/speech';
import type { Engine, VoicesProcess } from './engineProcess';

/** calls often follow each other, so the models stay this long after one: together they hold about 1.1 GB */
export const KEEP_MS = 5 * 60_000;

export class Models {
  private engine?: { model: SpeechModel; words: string; spare?: SpeechModel; process: Engine };
  private voices?: VoicesProcess;
  private idle?: NodeJS.Timeout;

  constructor(
    private readonly o: {
      /** words: the user's own, which it looks out for. spare: the quicker one, for when this one can't keep up */
      engine(m: SpeechModel, words: string[], spare?: SpeechModel): Engine;
      /** undefined: the voice model isn't here yet */
      voices(): VoicesProcess | undefined;
      /** how long they stay after a recording */
      keepMs: number;
    },
  ) {}

  /** For a recording that begins now. They may still be loading: what they are sent meanwhile waits. */
  take(model: SpeechModel, words: string[] = [], spare?: SpeechModel): { engine: Engine; voices: VoicesProcess | null } {
    clearTimeout(this.idle);
    const key = words.join('\n');
    if (this.engine?.model !== model || this.engine.words !== key || this.engine.spare !== spare) {
      // it may still be writing down the call before
      this.engine?.process.retire();
      this.engine = { model, words: key, spare, process: this.o.engine(model, words, spare) };
    }
    this.voices ??= this.o.voices();
    // a model that can't be loaded tells the recording, which goes on without it
    const speech = this.engine.process.load();
    speech.catch(() => {});
    // one after the other: both at once can take so much of a slow computer that the sound being recorded breaks up
    this.voices?.load(speech).catch(() => {});
    return { engine: this.engine.process, voices: this.voices ?? null };
  }

  /** Nothing is being recorded or written down any more. */
  rest(): void {
    clearTimeout(this.idle);
    if (this.o.keepMs) this.idle = setTimeout(() => this.release(), this.o.keepMs);
    else this.release();
  }

  private release(): void {
    this.engine?.process.retire();
    this.voices?.retire();
    this.engine = this.voices = undefined;
  }

  /** the app is closing */
  close(): void {
    clearTimeout(this.idle);
    this.engine?.process.close();
    this.voices?.close();
  }
}
