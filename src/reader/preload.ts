import { contextBridge, ipcRenderer } from 'electron';
import type { ReaderBridge, ReaderJob } from './job';

const bridge: ReaderBridge = {
  onJob: (fn) => {
    ipcRenderer.on('job', (_e, job: ReaderJob) => fn(job));
    void ipcRenderer.invoke('ready');
  },
  read: (file, start, end) => ipcRenderer.invoke('read', file, start, end),
  opened: (files, seconds) => ipcRenderer.invoke('opened', files, seconds),
  picture: (loud) => ipcRenderer.invoke('picture', loud),
  sound: (file, ms, samples) => ipcRenderer.invoke('sound', file, ms, samples),
  write: (position, data) => ipcRenderer.invoke('write', position, data),
  done: () => ipcRenderer.invoke('done'),
  failed: (why) => ipcRenderer.invoke('failed', why),
};
contextBridge.exposeInMainWorld('reader', bridge);
