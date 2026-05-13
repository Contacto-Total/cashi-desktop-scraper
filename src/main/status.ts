/**
 * Estado global compartido entre poller, tray y renderer.
 * El renderer suscribe via IPC y refresca su vista cuando cambia.
 */
import { BrowserWindow } from 'electron';
import type { AppStatus } from '../shared/types.js';
import { config } from './config.js';

let currentStatus: AppStatus = {
  connected: false,
  paused: false,
  workerId: '',
  jobsCompletedToday: 0,
  jobsFailedToday: 0,
  lastJobAt: null,
  lastError: null,
};

const subscribers: Set<BrowserWindow> = new Set();

export function initStatus(): void {
  currentStatus.workerId = config.get('workerId');
  currentStatus.paused = config.get('paused');
}

export function setAppStatus(partial: Partial<AppStatus>): void {
  currentStatus = { ...currentStatus, ...partial };
  broadcast();
}

export function getAppStatus(): AppStatus {
  return { ...currentStatus };
}

export function subscribeWindow(win: BrowserWindow): void {
  subscribers.add(win);
  win.on('closed', () => subscribers.delete(win));
  // Initial state
  if (!win.isDestroyed()) {
    win.webContents.send('app:status', currentStatus);
  }
}

function broadcast(): void {
  for (const win of subscribers) {
    if (!win.isDestroyed()) {
      win.webContents.send('app:status', currentStatus);
    }
  }
}
