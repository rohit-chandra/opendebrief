import { contextBridge, ipcRenderer } from 'electron';
import type { AppState, BarState, Bridge } from './state';

const bridge: Bridge = {
  onState: (fn) => void ipcRenderer.on('state', (_e, s: AppState) => fn(s)),
  onBar: (fn) => void ipcRenderer.on('bar', (_e, s: BarState) => fn(s)),
  call: (what) => ipcRenderer.invoke(what),
  setName: (name) => ipcRenderer.invoke('name', name),
  setLanguage: (language) => ipcRenderer.invoke('language', language),
};
contextBridge.exposeInMainWorld('opendebrief', bridge);
