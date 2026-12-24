import type { SessionState } from '../main/session';
import type { Language } from '../languages';
import type { Track } from '../types';

export interface AppState {
  phase: 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  progress: { step: 'download' | 'unpack'; part: number } | null;
  /** bytes of the models still to be downloaded */
  download: number;
  error: string | null;
  name: string;
  /** what is spoken in the calls */
  language: Language;
  folder: string | null;
  meeting: SessionState | null;
  /** whether the floating recorder is on the screen */
  bar: boolean;
}
/** what the floating recorder shows */
export interface BarState {
  phase: 'recording' | 'saving' | 'saved' | 'failed';
  startedAt: number;
  level: Record<Track, number>;
  /** its buttons are out */
  open: boolean;
}
export interface Bridge {
  onState(fn: (s: AppState) => void): void;
  onBar(fn: (s: BarState) => void): void;
  /** window: bring the main window up. bar: show or hide the floating recorder. drag, drop: move it with the pointer. */
  call(what: 'ready' | 'setup' | 'start' | 'stop' | 'open' | 'window' | 'bar' | 'drag' | 'drop'): Promise<void>;
  setName(name: string): Promise<void>;
  setLanguage(language: string): Promise<void>;
}
