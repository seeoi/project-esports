import {
  AssetsModule,
  createCore,
  createLogger,
  ObsModule,
  GraphicsModule,
  PeopleModule,
  ScenesModule,
  ScoreModule,
  SourcesModule,
  ServerModule,
  TransitionsModule,
} from '@project-esports/core';
import { app, BrowserWindow, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { registerIpc } from './ipc.js';
import { JsonFileStorage } from './storage.js';
import { SystemModule } from './system-module.js';
import { VideoModule } from './video/video-module.js';

const log = createLogger('app');

/** Built overlay pages: next to the app when installed, in the repo during development. */
const overlaysDir = () =>
  app.isPackaged
    ? join(process.resourcesPath, 'overlays')
    : join(__dirname, '../../../../packages/overlays/dist');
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

  const assetsDir = join(app.getPath('userData'), 'assets');
  const video = new VideoModule();
  const storage = new JsonFileStorage(join(app.getPath('userData'), 'settings.json'));
  const core = createCore({
    logger: log,
    storage,
    modules: [
      new SystemModule({ window: () => win }),
      new ObsModule(),
      video,
      new ScenesModule(),
      new ScoreModule(),
      new SourcesModule(),
      new PeopleModule(),
      new AssetsModule({ dir: assetsDir }),
      new TransitionsModule(),
      new GraphicsModule(),
      // Token for companion apps (caster app, Stream Deck). Overlays connect read-only.
      new ServerModule({ token: randomUUID(), overlaysDir: overlaysDir(), assetsDir }),
    ],
  });

  const disposeIpc = registerIpc(core, () => win);
  await core.start();
  win = createWindow();
  // Every page load (including reloads) gets a fresh direct channel to the video worker.
  const contents = win.webContents;
  contents.on('did-finish-load', () => video.connectWindow(contents));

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
      .then(() => storage.flush())
      .catch((err) => log.error('shutdown failed', err))
      .finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}

main().catch((err) => {
  log.error('failed to start', err);
  app.quit();
});
