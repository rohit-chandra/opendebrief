import { contextBridge, ipcRenderer } from 'electron';
import type { AppState, Bridge } from './state';

const bridge: Bridge = {
  onState: (fn) => void ipcRenderer.on('state', (_e, s: AppState) => fn(s)),
  call: (what) => ipcRenderer.invoke(what),
  setName: (name) => ipcRenderer.invoke('name', name),
};
contextBridge.exposeInMainWorld('opendebrief', bridge);
