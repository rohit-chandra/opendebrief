import { contextBridge, ipcRenderer } from 'electron';
import type { AppState, BarState, Bridge } from './state';

const bridge: Bridge = {
  onState: (fn) => void ipcRenderer.on('state', (_e, s: AppState) => fn(s)),
  onBar: (fn) => void ipcRenderer.on('bar', (_e, s: BarState) => fn(s)),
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
  find: (query) => ipcRenderer.invoke('find', query),
  ask: (question) => ipcRenderer.invoke('ask', question),
  correct: (lines, name) => ipcRenderer.invoke('correct', lines, name),
  note: (meeting, ms, text) => ipcRenderer.invoke('note', meeting, ms, text),
  people: () => ipcRenderer.invoke('people'),
  exportMeeting: (dir, format, parts) => ipcRenderer.invoke('export', dir, format, parts),
  openExported: (what) => ipcRenderer.invoke('exported', what),
  setName: (name) => ipcRenderer.invoke('name', name),
  setAuto: (on) => ipcRenderer.invoke('auto', on),
  setLogin: (on) => ipcRenderer.invoke('login', on),
  setLanguage: (language) => ipcRenderer.invoke('language', language),
};
contextBridge.exposeInMainWorld('opendebrief', bridge);
