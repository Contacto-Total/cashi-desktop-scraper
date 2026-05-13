/**
 * Runner: por cada job recibido, crea/reutiliza un BrowserView oculto,
 * ejecuta checkDocumentOnPortal, y reporta el resultado al backend.
 *
 * Se ejecuta 1 job a la vez para no congestionar el portal ni gastar
 * captcha en paralelo. Si se necesita paralelismo, ejecutar más estaciones.
 */
import { BrowserView, BrowserWindow } from 'electron';
import { checkDocumentOnPortal } from './portal-client.js';
import { reportResult } from '../api-client.js';
import { getLogger } from '../logger.js';
import { config } from '../config.js';
import type { OsiptelJob, OsiptelResult, CheckStatus } from '../../shared/types.js';

let scrapingView: BrowserView | null = null;
let hostWindow: BrowserWindow | null = null;

/**
 * Llamar una sola vez al arrancar la app (después de tener el hostWindow listo
 * o pasar null si queremos usar una ventana off-screen).
 */
export function attachScrapingView(host: BrowserWindow): void {
  hostWindow = host;
}

function ensureView(): BrowserView {
  if (scrapingView) return scrapingView;
  scrapingView = new BrowserView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: 'persist:osiptel',  // mantiene cookies entre runs
    },
  });
  // Anexar a una ventana host invisible (Electron exige una ventana padre).
  // Ponemos las dimensiones a 1366x768 fuera del viewport visible.
  if (hostWindow) {
    hostWindow.setBrowserView(scrapingView);
    scrapingView.setBounds({ x: 0, y: 0, width: 1366, height: 768 });
  }
  scrapingView.webContents.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  );
  return scrapingView;
}

export async function processJob(job: OsiptelJob): Promise<void> {
  const log = getLogger();
  const t0 = Date.now();
  const view = ensureView();

  const outcome = await checkDocumentOnPortal(view, job.dni, job.dniType);
  const latencyMs = Date.now() - t0;

  const result: OsiptelResult = {
    validationId: job.validationId,
    workerId: config.get('workerId'),
    resultStatus: outcome.status as CheckStatus,
    lines: outcome.lines,
    latencyMs,
    captchaAttempts: outcome.captchaAttempts,
    httpStatus: 200,
    errorDetail: outcome.error ?? null,
  };

  const ok = await reportResult(result);
  log.info(
    {
      validationId: job.validationId,
      status: outcome.status,
      linesCount: outcome.lines?.length ?? 0,
      latencyMs,
      reported: ok,
    },
    'osiptel job done'
  );
}
