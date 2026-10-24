import { createCore, createLogger, ObsModule, ServerModule } from '@project-esports/core';
import { app, BrowserWindow, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { registerIpc } from './ipc.js';
import { loadNdi } from './ndi.js';
import { SystemModule } from './system-module.js';
import { VideoModule, type VideoFrame } from './video-module.js';

const log = createLogger('app');
let win: BrowserWindow | null = null;

function createWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1280,
    minHeight: 720,
    show: false,
    backgroundColor: '#0E0F13',
    title: 'Project Esports',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // keep video and timers smooth when the window is behind OBS
    },
  });
  w.once('ready-to-show', () => {
    w.maximize();
    w.show();
  });
  // Links open in the real browser, never inside the app.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void w.loadFile(join(__dirname, '../renderer/index.html'));
  return w;
}

async function main(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  await app.whenReady();

  const ndi = await loadNdi();
  if (!ndi) log.warn('NDI not available: video monitors disabled');

  const sendFrame = (frame: VideoFrame): boolean => {
    if (!win || win.isDestroyed()) return false;
    win.webContents.send('video:frame', frame);
    return true;
  };
  const video = new VideoModule(ndi, sendFrame);
  const core = createCore({
    logger: log,
    modules: [
      new SystemModule(),
      new ObsModule(),
      video,
      // Token for companion apps (caster app, Stream Deck). Overlays connect read-only.
      new ServerModule({ token: randomUUID() }),
    ],
  });

  const disposeIpc = registerIpc(core, video, () => win);
  await core.start();
  win = createWindow();

  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  let quitting = false;
  app.on('before-quit', (e) => {
    if (quitting) return;
    e.preventDefault();
    quitting = true;
    disposeIpc();
    core
      .stop()
      .catch((err) => log.error('shutdown failed', err))
      .finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}

main().catch((err) => {
  log.error('failed to start', err);
  app.quit();
});
