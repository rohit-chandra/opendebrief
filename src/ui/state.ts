import type { SessionState } from '../main/session';

export interface AppState {
  phase: 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  progress: { step: 'download' | 'unpack'; part: number } | null;
  error: string | null;
  name: string;
  folder: string | null;
  meeting: SessionState | null;
}
export interface Bridge {
  onState(fn: (s: AppState) => void): void;
  call(what: 'ready' | 'setup' | 'start' | 'stop' | 'open'): Promise<void>;
  setName(name: string): Promise<void>;
}
