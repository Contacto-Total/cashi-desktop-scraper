/**
 * UI renderer. Habla con el main process via window.cashiAPI (preload).
 */
import type { AppStatus } from '../shared/types.js';
import type { PersistedConfig } from '../main/config.js';

declare global {
  interface Window {
    cashiAPI: {
      config: {
        getAll(): Promise<PersistedConfig>;
        set(key: keyof PersistedConfig, value: unknown): Promise<boolean>;
      };
      status: {
        get(): Promise<AppStatus>;
        onUpdate(cb: (s: AppStatus) => void): () => void;
      };
      backend: { ping(): Promise<boolean> };
      ui: { onNavigate(cb: (tab: string) => void): () => void };
    };
  }
}

(async function bootstrap() {
  // Tabs
  document.querySelectorAll('.tab').forEach(t => {
    t.addEventListener('click', () => activateTab((t as HTMLElement).dataset.tab!));
  });
  window.cashiAPI.ui.onNavigate(activateTab);

  // Config form
  const cfg = await window.cashiAPI.config.getAll();
  ($('c-backendUrl') as HTMLInputElement).value = cfg.backendUrl;
  ($('c-workerToken') as HTMLInputElement).value = cfg.workerToken;
  ($('c-twoCaptcha') as HTMLInputElement).value = cfg.twoCaptchaApiKey;
  ($('c-pollInterval') as HTMLInputElement).value = String(cfg.pollIntervalMs);
  ($('c-jobsPerClaim') as HTMLInputElement).value = String(cfg.jobsPerClaim);

  $('btn-save')!.addEventListener('click', async () => {
    await window.cashiAPI.config.set('backendUrl', ($('c-backendUrl') as HTMLInputElement).value.trim());
    await window.cashiAPI.config.set('workerToken', ($('c-workerToken') as HTMLInputElement).value.trim());
    await window.cashiAPI.config.set('twoCaptchaApiKey', ($('c-twoCaptcha') as HTMLInputElement).value.trim());
    await window.cashiAPI.config.set('pollIntervalMs', Number(($('c-pollInterval') as HTMLInputElement).value));
    await window.cashiAPI.config.set('jobsPerClaim', Number(($('c-jobsPerClaim') as HTMLInputElement).value));
    toast('Configuración guardada', 'success');
  });

  $('btn-ping')!.addEventListener('click', async () => {
    const ok = await window.cashiAPI.backend.ping();
    toast(ok ? 'Conexión OK' : 'No se pudo conectar', ok ? 'success' : 'error');
  });

  // Status
  const initial = await window.cashiAPI.status.get();
  renderStatus(initial);
  window.cashiAPI.status.onUpdate(renderStatus);
})();

function activateTab(tabName: string): void {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  const tab = document.querySelector(`.tab[data-tab="${tabName}"]`);
  const panel = document.getElementById(`panel-${tabName}`);
  if (tab) tab.classList.add('active');
  if (panel) panel.classList.add('active');
}

function renderStatus(s: AppStatus): void {
  setPill('s-conn', s.connected ? 'Conectado' : 'Desconectado', s.connected ? 'green' : 'red');
  setPill('s-paused', s.paused ? 'Pausado' : 'Activo', s.paused ? 'yellow' : 'green');
  setText('s-workerId', s.workerId || '—');
  setText('s-completed', String(s.jobsCompletedToday));
  setText('s-failed', String(s.jobsFailedToday));
  setText('s-lastJob', s.lastJobAt ? new Date(s.lastJobAt).toLocaleTimeString() : '—');
  setText('s-lastError', s.lastError || '—');
}

function setPill(id: string, text: string, color: 'green' | 'red' | 'gray' | 'yellow'): void {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = `pill ${color}`;
}

function setText(id: string, text: string): void {
  const el = $(id);
  if (el) el.textContent = text;
}

function toast(msg: string, kind: 'success' | 'error'): void {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = `toast ${kind}`;
  (t as HTMLElement).style.display = 'block';
  setTimeout(() => { (t as HTMLElement).style.display = 'none'; }, 3000);
}

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}
