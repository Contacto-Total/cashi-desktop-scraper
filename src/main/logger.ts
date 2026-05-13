import pino from 'pino';
import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Logger estructurado JSON con archivo rotativo en %APPDATA%\cashi-desktop-scraper\logs\.
 *
 * Reglas de privacidad:
 *  - NUNCA loggear DNI plaintext.
 *  - El campo dni se reemplaza por dniLast3 (últimos 3 dígitos enmascarados).
 */
let logger: pino.Logger;

export function initLogger(): pino.Logger {
  if (logger) return logger;

  const logsDir = join(app.getPath('userData'), 'logs');
  try { mkdirSync(logsDir, { recursive: true }); } catch { /* ignore */ }

  const logFile = join(logsDir, `app-${todayStamp()}.log`);

  // En desarrollo: console pretty + archivo. En prod: solo archivo.
  const isDev = !app.isPackaged;
  const transport = isDev
    ? pino.transport({
        targets: [
          { target: 'pino-pretty', level: 'debug', options: { colorize: true } },
          { target: 'pino/file', level: 'info', options: { destination: logFile, mkdir: true } },
        ],
      })
    : pino.transport({
        target: 'pino/file',
        options: { destination: logFile, mkdir: true },
      });

  logger = pino({ level: isDev ? 'debug' : 'info', base: { service: 'cashi-desktop-scraper' } }, transport);
  logger.info({ logFile }, 'logger initialized');
  return logger;
}

export function getLogger(): pino.Logger {
  if (!logger) throw new Error('logger not initialized');
  return logger;
}

export function maskDni(dni: string | null | undefined): string {
  if (!dni || dni.length < 3) return '***';
  return '*****' + dni.slice(-3);
}

function todayStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
