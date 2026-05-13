/**
 * Entry point del Electron main process.
 *
 * Responsabilidades:
 *  - Single-instance lock (solo una instancia del app por usuario).
 *  - Inicializar logger, config, status, IPC handlers.
 *  - Crear ventana de status (oculta por default).
 *  - Crear tray icon.
 *  - Iniciar poller del backend.
 *  - Mantener app viva al cerrar la ventana (tray-driven).
 */
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { initLogger, getLogger } from './logger.js';
import { config } from './config.js';
import { initStatus, getAppStatus, subscribeWindow, setAppStatus } from './status.js';
import { createTray, refreshTrayMenu } from './tray.js';
import { startPolling, stopPolling } from './osiptel/poller.js';
import { attachScrapingView } from './osiptel/runner.js';
import { resetClient, ping } from './api-client.js';

let statusWindow: BrowserWindow | null = null;

// ----- Single-instance lock -----
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

app.on('second-instance', () => {
  if (statusWindow) {
    statusWindow.show();
    statusWindow.focus();
  }
});

// ----- App lifecycle -----
app.whenReady().then(async () => {
  initLogger();
  initStatus();
  const log = getLogger();
  log.info({ workerId: config.get('workerId') }, 'app ready');

  statusWindow = createStatusWindow();
  attachScrapingView(statusWindow);

  registerIpcHandlers();
  createTray(() => getOrCreateStatusWindow());

  startPolling();
});

// No queremos que la app se cierre al cerrar la ventana - vive en tray.
app.on('window-all-closed', (e: Electron.Event) => {
  e.preventDefault();
});

app.on('before-quit', () => {
  stopPolling();
});

// ----- Status window -----
function createStatusWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 520,
    height: 480,
    show: false,
    resizable: true,
    minimizable: true,
    maximizable: false,
    title: 'Cashi Desktop Scraper',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: join(__dirname, 'preload.js'),
    },
  });

  win.removeMenu();
  win.loadFile(join(__dirname, '..', 'renderer', 'index.html'));

  win.on('close', (e) => {
    if (!isQuitting()) {
      e.preventDefault();
      win.hide();
    }
  });

  // Abrir links externos en navegador, no en la ventana
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  subscribeWindow(win);
  return win;
}

let isQuitFlag = false;
function isQuitting(): boolean { return isQuitFlag; }
app.on('before-quit', () => { isQuitFlag = true; });

function getOrCreateStatusWindow(): BrowserWindow {
  if (!statusWindow || statusWindow.isDestroyed()) {
    statusWindow = createStatusWindow();
  }
  return statusWindow;
}

// ----- IPC handlers (renderer -> main) -----
function registerIpcHandlers(): void {
  ipcMain.handle('config:get-all', () => config.getAll());
  ipcMain.handle('config:set', (_e, key: string, value: unknown) => {
    config.set(key as never, value as never);
    if (key === 'backendUrl' || key === 'workerToken') {
      resetClient();
    }
    if (key === 'paused') {
      setAppStatus({ paused: Boolean(value) });
      refreshTrayMenu(() => getOrCreateStatusWindow());
    }
    return true;
  });
  ipcMain.handle('status:get', () => getAppStatus());
  ipcMain.handle('backend:ping', async () => ping());
}
