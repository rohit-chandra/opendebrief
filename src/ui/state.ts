import type { PastMeeting } from '../main/history';
import type { Tier } from '../minutes/model';
import type { JiraState, Order } from '../main/jira';
import type { SummaryState } from '../main/minutes';
import type { Person, Project } from '../jira/jira';
import type { SpeechState } from '../main/speech';
import type { Quality } from '../model/speech';
import type { SessionState } from '../main/session';
import type { Os } from '../main/system';
import type { Language } from '../languages';
import type { Track } from '../types';

export interface AppState {
  os: Os;
  phase: 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  progress: { step: 'download' | 'unpack'; part: number } | null;
  /** bytes of the models still to be downloaded */
  download: number;
  error: string | null;
  name: string;
  /** what is spoken in the calls */
  language: Language;
  folder: string | null;
  /** the meeting in the window: the one being recorded, the one that just ended, or an old one */
  meeting: SessionState | null;
  /** the meeting was opened from the list of past meetings */
  old: boolean;
  /** the list of past meetings, while it is open */
  past: PastMeeting[] | null;
  /** whether the floating recorder is on the screen */
  bar: boolean;
  summary: SummaryState;
  speech: SpeechState;
  jira: JiraState;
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
  /** again: write this meeting's summary, or write it once more. past: open the list of past meetings. home: leave it. window: bring the main window up. bar: show or hide the floating recorder. drop: the pointer let go of it. over, out: the pointer is on it. */
  call(what: 'ready' | 'setup' | 'start' | 'stop' | 'open' | 'again' | 'past' | 'home' | 'window' | 'bar' | 'drop' | 'over' | 'out'): Promise<void>;
  /** the floating recorder is held here, in its window, and follows the pointer until `drop` */
  dragBar(x: number, y: number): Promise<void>;
  setName(name: string): Promise<void>;
  /** use this summary model, and download it first if it isn't here */
  setModel(tier: Tier): Promise<void>;
  /** use this speech model for English, and download it if it isn't here */
  setSpeech(quality: Quality): Promise<void>;
  setLanguage(language: string): Promise<void>;
  /** open the past meeting in this folder */
  openMeeting(dir: string): Promise<void>;
  /** load: read what the review of tickets needs. page: open the sign-in page once more */
  jira(what: 'load' | 'signIn' | 'page' | 'cancel' | 'signOut'): Promise<void>;
  setJira(what: 'site' | 'type' | 'project', value: string | Project): Promise<void>;
  findProjects(search: string): Promise<Project[]>;
  findPeople(search: string): Promise<Person[]>;
  /** who these names from the transcript are in Jira, null when it isn't certain */
  matchPeople(names: string[]): Promise<Record<string, Person | null>>;
  /** make these tickets from the meeting in this folder, if it is still the one in the window */
  createTickets(dir: string, order: Order): Promise<void>;
  /** open this task's ticket in the browser */
  openTicket(task: number): Promise<void>;
}
