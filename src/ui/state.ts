import type { Assistant, AssistantsState } from '../main/assistants';
import type { Format, Parts } from '../export/paper';
import type { Exported } from '../main/export';
import type { Brief } from '../brief/brief';
import type { CalendarState } from '../main/calendar';
import type { About, FindState } from '../main/find';
import type { PastMeeting } from '../main/history';
import type { Agent } from '../agents/agents';
import type { Tier } from '../minutes/model';
import type { Style } from '../minutes/styles';
import type { Email, Way } from '../email/email';
import type { EmailState, Opened } from '../main/email';
import type { JiraState, Order } from '../main/jira';
import type { SummaryState } from '../main/minutes';
import type { Board, Person, Project } from '../jira/jira';
import type { RecordingsState } from '../main/recordings';
import type { SpeechState } from '../main/speech';
import type { Quality } from '../model/speech';
import type { SessionState } from '../main/session';
import type { Os } from '../main/system';
import type { Language } from '../languages';
import type { Track } from '../types';

/** what each system calls the place that deleted things go to */
export const TRASH: Record<Os, string> = { windows: 'Recycle Bin', mac: 'Trash', linux: 'trash' };

export interface AppState {
  os: Os;
  /** the guided setup is open: the first time, or once more from the settings */
  guide: 'first' | 'again' | null;
  phase: 'setup' | 'idle' | 'starting' | 'recording' | 'stopping';
  /** what the window shows. live: the call that is being recorded. done: a finished meeting. past: all of them */
  page: 'home' | 'live' | 'done' | 'past' | 'settings';
  /** the call that is being recorded, whatever the window shows */
  call: { startedAt: number } | null;
  progress: { step: 'download' | 'unpack'; part: number } | null;
  /** bytes of the models still to be downloaded */
  download: number;
  error: string | null;
  name: string;
  /** what is spoken in the calls */
  language: Language;
  folder: string | null;
  /** the meeting in the window: the one being recorded, or, while a finished one is read, that one */
  meeting: SessionState | null;
  /** the meeting was opened from the list of past meetings */
  old: boolean;
  /** which tracks of it have their sound */
  sound: Record<Track, boolean>;
  /** the last name corrected in it, which can be taken back. kept: minutes.md still has the old one, because its owner changed that file */
  corrected: { from: string; to: string; lines: number; kept: boolean } | null;
  /** the task discarded last in it, until it is put back or a name is corrected. ticket: the one it has in Jira, which stays. kept: minutes.md still has it, because its owner changed that file */
  discarded: { text: string; line: number; ticket: string | null; kept: boolean } | null;
  /** the search in the past meetings; it stays while one of them is read */
  find: FindState;
  /** whether the floating recorder is on the screen */
  bar: boolean;
  /** recording starts and stops with the user's calls */
  auto: boolean;
  /** the user's own words, which must be spelled right */
  words: string[];
  /** the app opens when the user logs in, says the system */
  login: boolean;
  summary: SummaryState;
  speech: SpeechState;
  jira: JiraState;
  assistants: AssistantsState;
  /** recordings that are turned into text */
  recordings: RecordingsState;
  /** counts up when the meeting in the window gets another text */
  text: number;
  email: EmailState;
  calendar: CalendarState;
}
/** what the floating recorder shows */
export interface BarState {
  phase: 'recording' | 'saving' | 'saved' | 'failed';
  /** it has just started by itself */
  began: boolean;
  startedAt: number;
  level: Record<Track, number>;
  /** its buttons are out */
  open: boolean;
}
export interface Bridge {
  onState(fn: (s: AppState) => void): void;
  /** the finished meetings, newest first, each time that something about them changed */
  onMeetings(fn: (list: PastMeeting[]) => void): void;
  onBar(fn: (s: BarState) => void): void;
  /** the card before a meeting has something to show */
  onNudge(fn: (b: Brief) => void): void;
  /** show the brief for this meeting */
  onBrief(fn: (id: string) => void): void;
  /** undo: take the last corrected name back. again: write this meeting's summary, or write it once more. home, live, past, settings: go to that page. hush: the answer was read. copy: this meeting's summary, as text. guide: go through the setup once more. guided: it is done, or was closed. window: bring the main window up. bar: show or hide the floating recorder. drop: the pointer let go of it. over, out: the pointer is on it. */
  call(what: 'ready' | 'setup' | 'start' | 'stop' | 'open' | 'again' | 'undo' | 'past' | 'home' | 'live' | 'settings' | 'hush' | 'copy' | 'guide' | 'guided' | 'window' | 'bar' | 'drop' | 'over' | 'out'): Promise<void>;
  /** the floating recorder is held here, in its window, and follows the pointer until `drop` */
  dragBar(x: number, y: number): Promise<void>;
  /** save the meeting in this folder as a file, if it is still the one in the window. The user is asked where */
  exportMeeting(dir: string, format: Format, parts: Parts): Promise<Exported>;
  /** open the file that was just saved, or the folder it is in */
  openExported(what: 'file' | 'folder'): Promise<void>;
  /** ask about this file, to turn it into a meeting */
  bring(file: File): Promise<void>;
  /** again: ask about the open meeting's recording. back: bring its earlier text back. forget: close the question. cancel: stop the one being written. open, away: the one that is ready */
  recordings(what: 'again' | 'back' | 'forget' | 'cancel' | 'open' | 'away'): Promise<void>;
  /** yes to the question with this number */
  begin(id: number, answer: { title: string; startedAt: number; language: string }): Promise<void>;
  setName(name: string): Promise<void>;
  /** have this coding agent or model write the summaries, and download a model first if it isn't here. more: the user's own command for an agent, or 'ask' for a model that is only to answer questions */
  setModel(what: Tier | Agent, more?: string): Promise<void>;
  /** look which coding agents are on this computer */
  agents(): Promise<void>;
  /** show the meeting in the window in this style, and write what is missing for it */
  setStyle(style: Style): Promise<void>;
  /** use this speech model for English, and download it if it isn't here */
  setSpeech(quality: Quality): Promise<void>;
  setWords(words: string[]): Promise<void>;
  /** people from past meetings, to begin the list with */
  names(): Promise<string[]>;
  /** start and stop with the user's calls */
  setAuto(on: boolean): Promise<void>;
  /** on, off: whether AI assistants may read the past meetings. open: their page is on the screen. look: has one done so? Else tell this one how to */
  assistants(what: 'on' | 'off' | 'open' | 'look' | Assistant): Promise<void>;
  /** open when the user logs in */
  setLogin(on: boolean): Promise<void>;
  setLanguage(language: string): Promise<void>;
  /** open the past meeting in this folder */
  openMeeting(dir: string): Promise<void>;
  /** load: read what the review of tickets needs. page: open the sign-in page once more. own, agent: who makes the tickets, the user's sign-in here or their coding agent */
  jira(what: 'load' | 'signIn' | 'page' | 'cancel' | 'signOut' | 'own' | 'agent'): Promise<void>;
  /** board null: none. sprint null: the backlog */
  setJira(what: 'site' | 'type' | 'project' | 'board' | 'sprint', value: string | number | Project | Board | null): Promise<void>;
  findProjects(search: string): Promise<Project[]>;
  findBoards(search: string): Promise<Board[]>;
  findPeople(search: string): Promise<Person[]>;
  /** who these names from the transcript are in Jira, null when it isn't certain */
  matchPeople(names: string[]): Promise<Record<string, Person | null>>;
  /** make these tickets from the meeting in this folder, if it is still the one in the window */
  createTickets(dir: string, order: Order): Promise<void>;
  /** open this task's ticket in the browser */
  openTicket(task: number): Promise<void>;
  /** draft a follow-up email for each meeting */
  setEmail(on: boolean): Promise<void>;
  /** where the email opens */
  /** draft one about the finished meeting in this folder, whether or not all meetings get one */
  wantEmail(dir: string): Promise<void>;
  setEmailWay(way: Way): Promise<void>;
  /** keep what was typed in the email of the meeting in this folder. null: back to the draft from the summary */
  saveEmail(dir: string, typed: Email | null): Promise<void>;
  /** open it in the user's own email. Nothing is sent */
  openEmail(dir: string): Promise<Opened>;
  copyEmail(dir: string): Promise<void>;
  /** signIn: with Microsoft. page: open its page once more. link: connect the calendar at this address. off: forget the calendar. tell: a card on the screen before each meeting. look: read the recorded meetings again. done: tick a task */
  calendar(what: 'signIn' | 'page' | 'cancel' | 'link' | 'off' | 'tell' | 'look' | 'done', value?: string | boolean | { dir: string; task: number; done: boolean }): Promise<void>;
  /** the card before a meeting: open the brief, close the card, or the pointer is on it or has left it */
  nudge(what: 'open' | 'close' | 'stay' | 'go'): Promise<void>;
  /** look for these words in the finished meetings. only: just in these folders. An empty query gets the meetings ready for one */
  find(query: string, only?: string[] | null): Promise<void>;
  /** answer this from the call that is being recorded, the meeting in the window, or all meetings */
  ask(question: string, about: About): Promise<void>;
  /** these lines of the finished meeting in the window were said by this person. Their places in it, all with the same name so far */
  correct(lines: number[], name: string): Promise<void>;
  /** Move the finished meeting in this folder to the system's trash, if it is still the one in the window. Answers why it could not be done, or null. */
  removeMeeting(dir: string): Promise<string | null>;
  /** take this task off the finished meeting's list (off), or put a discarded one back. at: its place among those. text: what it says */
  moveTask(at: number, text: string, off: boolean): Promise<void>;
  /** Keep this note of the meeting that began at `meeting`. ms: when you began to write it, which is also its name. Without text it goes away. */
  note(meeting: number, ms: number, text: string): Promise<void>;
  /** the names to choose from: who was heard, and who else was in the call */
  people(): Promise<string[]>;
}
