import type { PastMeeting } from '../main/history';
import { contextBridge, ipcRenderer } from 'electron';
import type { Brief } from '../brief/brief';
import type { AppState, BarState, Bridge } from './state';

const bridge: Bridge = {
  onState: (fn) => void ipcRenderer.on('state', (_e, s: AppState) => fn(s)),
  onMeetings: (fn) => void ipcRenderer.on('meetings', (_e, list: PastMeeting[]) => fn(list)),
  onBar: (fn) => void ipcRenderer.on('bar', (_e, s: BarState) => fn(s)),
  onNudge: (fn) => void ipcRenderer.on('nudge', (_e, b: Brief) => fn(b)),
  onBrief: (fn) => void ipcRenderer.on('brief', (_e, id: string) => fn(id)),
  call: (what) => ipcRenderer.invoke(what),
  dragBar: (x, y) => ipcRenderer.invoke('drag', x, y),
  setModel: (tier) => ipcRenderer.invoke('model', tier),
  setSpeech: (quality) => ipcRenderer.invoke('speech', quality),
  openMeeting: (dir) => ipcRenderer.invoke('meeting', dir),
  jira: (what) => ipcRenderer.invoke('jira', what),
  setJira: (what, value) => ipcRenderer.invoke('jira-set', what, value),
  findProjects: (search) => ipcRenderer.invoke('jira-projects', search),
  findBoards: (search) => ipcRenderer.invoke('jira-boards', search),
  findPeople: (search) => ipcRenderer.invoke('jira-people', search),
  matchPeople: (names) => ipcRenderer.invoke('jira-match', names),
  createTickets: (dir, order) => ipcRenderer.invoke('jira-create', dir, order),
  openTicket: (task) => ipcRenderer.invoke('jira-open', task),
  setEmail: (on) => ipcRenderer.invoke('email-on', on),
  wantEmail: (dir) => ipcRenderer.invoke('email-want', dir),
  setEmailWay: (way) => ipcRenderer.invoke('email-way', way),
  saveEmail: (dir, typed) => ipcRenderer.invoke('email-save', dir, typed),
  openEmail: (dir) => ipcRenderer.invoke('email-send', dir),
  copyEmail: (dir) => ipcRenderer.invoke('email-copy', dir),
  calendar: (what, value) => ipcRenderer.invoke('calendar', what, value),
  nudge: (what) => ipcRenderer.invoke('nudge', what),
  find: (query, only) => ipcRenderer.invoke('find', query, only),
  ask: (question, about) => ipcRenderer.invoke('ask', question, about),
  correct: (lines, name) => ipcRenderer.invoke('correct', lines, name),
  note: (meeting, ms, text) => ipcRenderer.invoke('note', meeting, ms, text),
  removeMeeting: (dir) => ipcRenderer.invoke('remove', dir),
  people: () => ipcRenderer.invoke('people'),
  setName: (name) => ipcRenderer.invoke('name', name),
  setAuto: (on) => ipcRenderer.invoke('auto', on),
  setLogin: (on) => ipcRenderer.invoke('login', on),
  setLanguage: (language) => ipcRenderer.invoke('language', language),
};
contextBridge.exposeInMainWorld('opendebrief', bridge);
