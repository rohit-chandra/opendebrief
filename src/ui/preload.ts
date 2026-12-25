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
  find: (query) => ipcRenderer.invoke('find', query),
  ask: (question) => ipcRenderer.invoke('ask', question),
  correct: (lines, name) => ipcRenderer.invoke('correct', lines, name),
  people: () => ipcRenderer.invoke('people'),
  setName: (name) => ipcRenderer.invoke('name', name),
  setLanguage: (language) => ipcRenderer.invoke('language', language),
};
contextBridge.exposeInMainWorld('opendebrief', bridge);
