import type { Tier } from '../minutes/model';
import type { SummaryState } from '../main/minutes';
import type { SessionState } from '../main/session';
import type { Track } from '../types';

export interface AppState {
  phase: 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  progress: { step: 'download' | 'unpack'; part: number } | null;
  error: string | null;
  name: string;
  folder: string | null;
  meeting: SessionState | null;
  /** whether the floating recorder is on the screen */
  bar: boolean;
  summary: SummaryState;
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
  /** again: write this meeting's summary once more. window: bring the main window up. bar: show or hide the floating recorder. drag, drop: move it with the pointer. */
  call(what: 'ready' | 'setup' | 'start' | 'stop' | 'open' | 'again' | 'window' | 'bar' | 'drag' | 'drop'): Promise<void>;
  setName(name: string): Promise<void>;
  /** use this summary model, and download it first if it isn't here */
  setModel(tier: Tier): Promise<void>;
}
