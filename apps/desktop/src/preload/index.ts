import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { DesktopApi } from './api.js';

function listen<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: DesktopApi = {
  snapshot: () => ipcRenderer.invoke('core:snapshot'),
  command: (name, input) => ipcRenderer.invoke('core:command', name, input),
  onPatch: (listener) => listen('core:patch', listener),
  onFrame: (listener) => listen('video:frame', listener),
  ackFrame: (slot) => ipcRenderer.send('video:ack', slot),
};

contextBridge.exposeInMainWorld('api', api);
