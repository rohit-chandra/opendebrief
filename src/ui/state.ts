import type { SessionState } from '../main/session';
import type { Os } from '../main/system';
import type { Track } from '../types';

export interface AppState {
  os: Os;
  phase: 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  progress: { step: 'download' | 'unpack'; part: number } | null;
  error: string | null;
  name: string;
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
  /** window: bring the main window up. bar: show or hide the floating recorder. drag, drop: move it with the pointer. over, out: the pointer is on it. */
  call(what: 'ready' | 'setup' | 'start' | 'stop' | 'open' | 'window' | 'bar' | 'drag' | 'drop' | 'over' | 'out'): Promise<void>;
  setName(name: string): Promise<void>;
}
