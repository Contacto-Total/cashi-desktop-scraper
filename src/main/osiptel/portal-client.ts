/**
 * Cliente del portal Osiptel - https://checatuslineas.osiptel.gob.pe/
 *
 * Versión Electron: usa BrowserView (Chromium real, headless desde la
 * perspectiva del usuario pero ventana legítima desde la perspectiva del portal).
 *
 * Flujo (mismo que en el worker Node.js pero usando webContents.executeJavaScript):
 *  1. Cargar portal.
 *  2. Esperar #IdTipoDoc en el DOM.
 *  3. Seleccionar tipo de documento + llenar número.
 *  4. Leer sitekey + action del reCAPTCHA v3.
 *  5. Pedir token a 2Captcha.
 *  6. Inyectar token en #GoogleCaptchaToken.
 *  7. Submit (#btnBuscar).
 *  8. Esperar #GridConsulta tbody tr.
 *  9. Parsear filas: modalidad | número (5 visibles + ****) | operador.
 *
 * Privacidad: el nombre del titular nunca se lee del DOM aquí; solo lo
 * que viene en la grilla pública (operador + prefijo + modalidad).
 */
import type { BrowserView } from 'electron';
import { solveRecaptchaV3, CaptchaError } from './captcha-solver.js';
import { getLogger, maskDni } from '../logger.js';
import type { DocumentType, OperatorCode, OsiptelLine } from '../../shared/types.js';

const PORTAL_URL = 'https://checatuslineas.osiptel.gob.pe/';

const SEL = {
  docTypeSelect: '#IdTipoDoc',
  docNumberInput: '#NumeroDocumento',
  submitButton: '#btnBuscar',
  captchaTokenHidden: '#GoogleCaptchaToken',
  captchaActionHidden: '#hiddenAction',
  captchaSitekeyHidden: '#hiddenRecaptchaKey',
  resultTableRows: '#GridConsulta tbody tr',
  banIndicator: '.captcha-blocked, .acceso-bloqueado, .alert-danger',
};

const DOC_TYPE_VALUE: Record<DocumentType, string> = {
  DNI: '1',
  CE: '2',
  PASAPORTE: '3',
  RUC: '4',
};

const NAV_TIMEOUT_MS = 30_000;
const PER_CHECK_BUDGET_MS = 120_000;

export interface PortalCheckOutcome {
  status: 'OK' | 'NOT_FOUND' | 'CAPTCHA_FAIL' | 'BANNED' | 'ERROR';
  lines: OsiptelLine[] | null;
  captchaAttempts: number;
  error?: string;
}

export async function checkDocumentOnPortal(
  view: BrowserView,
  dni: string,
  dniType: DocumentType
): Promise<PortalCheckOutcome> {
  const log = getLogger();
  log.info({ dniLast3: maskDni(dni), dniType }, 'osiptel check start');

  let captchaAttempts = 0;
  const wc = view.webContents;

  try {
    // Timeout global per-check
    const result = await withTimeout(PER_CHECK_BUDGET_MS, async () => {
      // 1. Navegar
      await wc.loadURL(PORTAL_URL);

      if (await isBanned(wc)) {
        return { status: 'BANNED' as const, lines: null, captchaAttempts, error: 'banned-on-load' };
      }

      // 2. Esperar form
      if (!await waitForSelector(wc, SEL.docTypeSelect, NAV_TIMEOUT_MS)) {
        return { status: 'ERROR' as const, lines: null, captchaAttempts, error: 'form-not-found' };
      }

      // 3. Llenar form
      await selectOption(wc, SEL.docTypeSelect, DOC_TYPE_VALUE[dniType]);
      await fillInput(wc, SEL.docNumberInput, dni);

      // 4-6. Captcha
      for (let attempt = 1; attempt <= 3; attempt++) {
        captchaAttempts = attempt;
        try {
          await injectRecaptchaV3Token(wc);
          break;
        } catch (err) {
          if (err instanceof CaptchaError && err.detail === 'no-api-key') {
            return { status: 'ERROR' as const, lines: null, captchaAttempts, error: 'no-captcha-api-key' };
          }
          log.warn({ attempt, err: errMsg(err) }, 'captcha attempt failed');
          if (attempt === 3) {
            return { status: 'CAPTCHA_FAIL' as const, lines: null, captchaAttempts, error: errMsg(err) };
          }
        }
      }

      // 7. Submit
      await clickButton(wc, SEL.submitButton);

      // 8. Esperar respuesta (tabla con filas, mensaje vacio o ban)
      const settled = await waitForResponseSettled(wc, NAV_TIMEOUT_MS);
      if (!settled) {
        return { status: 'ERROR' as const, lines: null, captchaAttempts, error: 'response-timeout' };
      }

      if (await isBanned(wc)) {
        return { status: 'BANNED' as const, lines: null, captchaAttempts, error: 'banned-after-submit' };
      }

      // 9. Parsear
      const lines = await parseGridConsulta(wc);
      if (lines === null) {
        return { status: 'ERROR' as const, lines: null, captchaAttempts, error: 'PARSER_BROKEN' };
      }
      if (lines.length === 0) {
        return { status: 'NOT_FOUND' as const, lines: [], captchaAttempts };
      }
      return { status: 'OK' as const, lines, captchaAttempts };
    });

    return result;
  } catch (err) {
    log.warn({ dniLast3: maskDni(dni), err: errMsg(err) }, 'portal check unexpected error');
    return { status: 'ERROR', lines: null, captchaAttempts, error: errMsg(err) };
  }
}

// ============================
// Helpers
// ============================

async function waitForSelector(wc: Electron.WebContents, selector: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await wc.executeJavaScript(
      `(() => { return document.querySelector(${JSON.stringify(selector)}) !== null; })()`,
      true
    ).catch(() => false);
    if (found) return true;
    await sleep(200);
  }
  return false;
}

async function selectOption(wc: Electron.WebContents, selector: string, value: string): Promise<void> {
  await wc.executeJavaScript(
    `(() => {
       const el = document.querySelector(${JSON.stringify(selector)});
       if (!el) return false;
       el.value = ${JSON.stringify(value)};
       el.dispatchEvent(new Event('change', { bubbles: true }));
       return true;
     })()`,
    true
  );
}

async function fillInput(wc: Electron.WebContents, selector: string, value: string): Promise<void> {
  await wc.executeJavaScript(
    `(() => {
       const el = document.querySelector(${JSON.stringify(selector)});
       if (!el) return false;
       el.focus();
       el.value = ${JSON.stringify(value)};
       el.dispatchEvent(new Event('input', { bubbles: true }));
       el.dispatchEvent(new Event('change', { bubbles: true }));
       return true;
     })()`,
    true
  );
}

async function clickButton(wc: Electron.WebContents, selector: string): Promise<void> {
  await wc.executeJavaScript(
    `(() => {
       const el = document.querySelector(${JSON.stringify(selector)});
       if (!el) return false;
       el.click();
       return true;
     })()`,
    true
  );
}

async function injectRecaptchaV3Token(wc: Electron.WebContents): Promise<void> {
  // Leer sitekey + action de la página
  const meta = await wc.executeJavaScript(
    `(() => {
       const keyEl = document.getElementById('hiddenRecaptchaKey');
       const actionEl = document.getElementById('hiddenAction');
       let sitekey = keyEl ? keyEl.value : null;
       if (!sitekey) {
         const scriptSrc = Array.from(document.querySelectorAll('script[src]'))
           .map(s => s.src)
           .find(s => s.includes('recaptcha/api.js?render='));
         if (scriptSrc) {
           const m = scriptSrc.match(/render=([^&]+)/);
           if (m) sitekey = m[1];
         }
       }
       return {
         sitekey,
         action: actionEl ? actionEl.value : 'submit',
         pageUrl: location.href,
       };
     })()`,
    true
  ) as { sitekey: string | null; action: string; pageUrl: string };

  if (!meta.sitekey) {
    throw new CaptchaError('site-key-not-found');
  }

  const token = await solveRecaptchaV3(meta.sitekey, meta.pageUrl, meta.action);

  await wc.executeJavaScript(
    `(() => {
       const el = document.getElementById('GoogleCaptchaToken');
       if (el) {
         el.value = ${JSON.stringify(token)};
         el.dispatchEvent(new Event('change', { bubbles: true }));
         return true;
       }
       return false;
     })()`,
    true
  );
}

async function waitForResponseSettled(wc: Electron.WebContents, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await wc.executeJavaScript(
      `(() => {
         const tableRow = document.querySelector('#GridConsulta tbody tr');
         const banned = document.querySelector('.captcha-blocked, .acceso-bloqueado');
         const dtEmpty = document.querySelector('#GridConsulta_wrapper .dataTables_empty');
         return Boolean(tableRow) || Boolean(banned) || Boolean(dtEmpty);
       })()`,
      true
    ).catch(() => false);
    if (status) return true;
    await sleep(500);
  }
  return false;
}

async function isBanned(wc: Electron.WebContents): Promise<boolean> {
  return await wc.executeJavaScript(
    `(() => {
       const els = document.querySelectorAll('.captcha-blocked, .acceso-bloqueado');
       for (const el of els) {
         const text = (el.textContent || '').toLowerCase();
         if (/bloque|prohibi|forbid|too many|límite|abuso/.test(text)) return true;
       }
       return /captcha-blocked|acceso-bloqueado|forbidden|429/i.test(location.href);
     })()`,
    true
  ).catch(() => false);
}

async function parseGridConsulta(wc: Electron.WebContents): Promise<OsiptelLine[] | null> {
  try {
    const rows = await wc.executeJavaScript(
      `(() => {
         const trs = document.querySelectorAll('#GridConsulta tbody tr');
         return Array.from(trs).map(tr => Array.from(tr.querySelectorAll('td')).map(td => (td.textContent||'').trim()));
       })()`,
      true
    ) as string[][];

    const parsed: OsiptelLine[] = [];
    for (const cells of rows) {
      if (cells.length < 3) continue;
      const modality = cells[0] || null;
      const phoneRaw = cells[1] || '';
      const operatorRaw = cells[2] || '';
      if (!/\d/.test(phoneRaw)) continue;

      const visibleDigits = phoneRaw.replace(/[^0-9]/g, '');
      if (visibleDigits.length === 0) continue;

      parsed.push({
        phonePrefix: visibleDigits.slice(0, 5),
        operator: normalizeOperator(operatorRaw),
        modality,
      });
    }
    return parsed;
  } catch (err) {
    getLogger().warn({ err: errMsg(err) }, 'parser failed reading GridConsulta');
    return null;
  }
}

function normalizeOperator(raw: string): OperatorCode {
  if (!raw) return 'OTRO';
  const upper = raw.trim().toUpperCase();
  if (upper.includes('CLARO') || upper.includes('AMERICA MOVIL')) return 'CLARO';
  if (upper.includes('MOVISTAR') || upper.includes('TELEFONICA') || upper.includes('TELEFÓNICA')) return 'MOVISTAR';
  if (upper.includes('ENTEL')) return 'ENTEL';
  if (upper.includes('BITEL') || upper.includes('VIETTEL')) return 'BITEL';
  return 'OTRO';
}

async function withTimeout<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('per-check-budget-exceeded')), ms);
  });
  try {
    return await Promise.race([fn(), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
