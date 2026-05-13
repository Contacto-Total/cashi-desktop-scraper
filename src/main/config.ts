/**
 * Configuración persistente entre arranques (usa electron-store).
 *
 * Se guarda en %APPDATA%\cashi-desktop-scraper\config.json.
 * Editable desde la UI; primer arranque pide los valores requeridos.
 */
import Store from 'electron-store';
import { randomUUID } from 'node:crypto';

export interface PersistedConfig {
  backendUrl: string;          // ej. https://api.contactototal.com.pe (donde corre web-service-cashi)
  workerToken: string;         // shared secret con el backend (header X-Worker-Token)
  twoCaptchaApiKey: string;    // necesario para resolver reCAPTCHA v3 del portal
  pollIntervalMs: number;      // cuán seguido pollear /jobs/claim (default 30s)
  jobsPerClaim: number;        // cuántos jobs reclama en cada poll (default 3)
  paused: boolean;             // si el usuario lo pausó manualmente
  workerId: string;            // identificador unico de esta estacion (se genera la primera vez)
}

const defaults: PersistedConfig = {
  backendUrl: '',
  workerToken: '',
  twoCaptchaApiKey: '',
  pollIntervalMs: 30000,
  jobsPerClaim: 3,
  paused: false,
  workerId: `desk-${randomUUID().substring(0, 8)}`,
};

// electron-store no tiene tipos perfectos para la API completa - usamos any
// para el constructor y tipamos manualmente los gets/sets de uso comun.
const store: any = new (Store as any)({ defaults });

export const config = {
  get<K extends keyof PersistedConfig>(key: K): PersistedConfig[K] {
    return store.get(key);
  },
  set<K extends keyof PersistedConfig>(key: K, value: PersistedConfig[K]): void {
    store.set(key, value);
  },
  getAll(): PersistedConfig {
    return store.store as PersistedConfig;
  },
  isReady(): boolean {
    const cfg = store.store as PersistedConfig;
    return Boolean(cfg.backendUrl) && Boolean(cfg.workerToken);
  },
};
