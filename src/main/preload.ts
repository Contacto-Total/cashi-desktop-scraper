/**
 * Preload script: expone una API segura al renderer vía contextBridge.
 * El renderer NO tiene Node integration directo (contextIsolation: true).
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { AppStatus } from '../shared/types.js';
import type { PersistedConfig } from './config.js';

contextBridge.exposeInMainWorld('cashiAPI', {
  config: {
    getAll: (): Promise<PersistedConfig> => ipcRenderer.invoke('config:get-all'),
    set: (key: keyof PersistedConfig, value: unknown): Promise<boolean> =>
      ipcRenderer.invoke('config:set', key, value),
  },
  status: {
    get: (): Promise<AppStatus> => ipcRenderer.invoke('status:get'),
    onUpdate: (cb: (status: AppStatus) => void): () => void => {
      const listener = (_e: unknown, status: AppStatus) => cb(status);
      ipcRenderer.on('app:status', listener);
      return () => ipcRenderer.removeListener('app:status', listener);
    },
  },
  backend: {
    ping: (): Promise<boolean> => ipcRenderer.invoke('backend:ping'),
  },
  ui: {
    onNavigate: (cb: (tab: string) => void): () => void => {
      const listener = (_e: unknown, tab: string) => cb(tab);
      ipcRenderer.on('app:navigate', listener);
      return () => ipcRenderer.removeListener('app:navigate', listener);
    },
  },
});
