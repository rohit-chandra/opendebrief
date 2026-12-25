// Which speech model the app uses, and getting another one in the background.

import type { Language } from '../languages';
import { hasSpeech, install, type Fetch, type Progress } from '../model/install';
import { ENGLISH, speechFor, usable, type Quality, type SpeechModel } from '../model/speech';

export interface SpeechState {
  /** the two for English. using: it writes the next recording */
  models: { quality: Quality; name: string; about: string; bytes: number; ready: boolean; using: boolean; /** the light one, on computers that are too slow for the other */ recommended: boolean }[];
  /** the one chosen for English, which may still have to be downloaded */
  choice: Quality;
  /** part: 0 to 1 */
  download: { quality: Quality; part: number } | null;
  error: string | null;
}

export class Speech {
  private download: SpeechState['download'] = null;
  private error: string | null = null;

  constructor(
    private readonly o: { root: string; choice: Quality; usual: Quality; save(choice: Quality): void; fetch: Fetch; extractScript: string; words(e: unknown): string; changed(): void },
  ) {}

  /** the model that this language should get */
  wanted(language: Language): SpeechModel {
    return speechFor(language, this.o.choice);
  }
  /** the one to record with now */
  now(language: Language): SpeechModel | undefined {
    return usable(this.o.root, language, this.o.choice);
  }

  show(language: Language): SpeechState {
    const now = this.now(language);
    const models = (['best', 'light'] as const).map((quality) => {
      const m = ENGLISH[quality];
      return { quality, name: m.name, about: m.about, bytes: m.bytes, ready: hasSpeech(this.o.root, m), using: m === now, recommended: quality === 'light' && this.o.usual === 'light' };
    });
    return { models, choice: this.o.choice, download: this.download, error: this.error };
  }

  /** Uses this one for English from now on. later: the first download of the app gets it. Otherwise it is fetched now, and until it is here the old one is used. */
  async choose(quality: Quality, later: boolean): Promise<void> {
    if (this.download) return;
    this.error = null;
    this.o.choice = quality;
    this.o.save(quality);
    const m = ENGLISH[quality];
    if (!later && !hasSpeech(this.o.root, m)) {
      const part = (p: Progress) => {
        this.download = { quality, part: p.step === 'download' ? Math.min(1, p.bytes / m.bytes) : 1 };
        this.o.changed();
      };
      part({ step: 'download', bytes: 0 });
      try {
        await install(this.o.root, m, { fetch: this.o.fetch, extractScript: this.o.extractScript, onProgress: part });
      } catch (e) {
        this.error = this.o.words(e);
      }
      this.download = null;
    }
    this.o.changed();
  }
}
