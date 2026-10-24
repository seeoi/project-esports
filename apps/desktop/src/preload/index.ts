import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { VIDEO_PORT_TAG, type DesktopApi } from './api.js';

function listen<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: DesktopApi = {
  snapshot: () => ipcRenderer.invoke('core:snapshot'),
  command: (name, input) => ipcRenderer.invoke('core:command', name, input),
  onPatch: (listener) => listen('core:patch', listener),
  onScenePreview: (listener) => listen('scenes:preview', listener),
};

contextBridge.exposeInMainWorld('api', api);

// MessagePorts can't cross contextBridge, so hand the video port to the page with postMessage.
ipcRenderer.on('video:port', (e) => {
  window.postMessage(
    VIDEO_PORT_TAG,
    window.location.origin === 'null' ? '*' : window.location.origin,
    e.ports,
  );
});
