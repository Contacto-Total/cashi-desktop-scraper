/**
 * Cliente 2Captcha para reCAPTCHA v3.
 * Misma estrategia que en el worker Node.js: pedimos a 2Captcha que
 * resuelva el captcha con sitekey + pageurl + action + min_score, y
 * recibimos un token que inyectamos en el form.
 */
import axios from 'axios';
import { getLogger } from '../logger.js';
import { config } from '../config.js';

export class CaptchaError extends Error {
  constructor(public readonly detail: string, message?: string) {
    super(message ?? detail);
    this.name = 'CaptchaError';
  }
}

interface SubmitResponse {
  status: number;
  request: string;
  error_text?: string;
}

interface ResultResponse {
  status: number;
  request: string;
  error_text?: string;
}

/**
 * Resuelve reCAPTCHA v3 vía 2Captcha (API in.php / res.php directa).
 * No requiere el SDK npm "2captcha-ts" - solo HTTP simple.
 */
export async function solveRecaptchaV3(
  sitekey: string,
  pageurl: string,
  action: string,
  minScore = 0.3
): Promise<string> {
  const apiKey = config.get('twoCaptchaApiKey');
  if (!apiKey) {
    throw new CaptchaError('no-api-key', '2Captcha API key no configurada');
  }

  const log = getLogger();

  // 1. Submit del captcha
  const submitParams = new URLSearchParams({
    key: apiKey,
    method: 'userrecaptcha',
    googlekey: sitekey,
    pageurl,
    version: 'v3',
    action,
    min_score: String(minScore),
    json: '1',
  });
  const submitRes = await axios.post<SubmitResponse>(
    'https://2captcha.com/in.php?' + submitParams.toString(),
    null,
    { timeout: 15000 }
  );
  if (submitRes.data.status !== 1) {
    throw new CaptchaError('submit-failed', submitRes.data.request ?? 'unknown');
  }
  const captchaId = submitRes.data.request;
  log.info({ captchaId }, '2captcha submit ok');

  // 2. Poll del resultado (2Captcha tarda 10-60s en resolver v3)
  const deadline = Date.now() + 120_000; // máx 2 min
  while (Date.now() < deadline) {
    await sleep(5000);
    const pollParams = new URLSearchParams({
      key: apiKey,
      action: 'get',
      id: captchaId,
      json: '1',
    });
    const pollRes = await axios.get<ResultResponse>(
      'https://2captcha.com/res.php?' + pollParams.toString(),
      { timeout: 10000 }
    );
    if (pollRes.data.status === 1) {
      log.info({ captchaId }, '2captcha resolved');
      return pollRes.data.request;
    }
    if (pollRes.data.request !== 'CAPCHA_NOT_READY') {
      throw new CaptchaError('solver-failed', pollRes.data.request);
    }
  }
  throw new CaptchaError('timeout', `2Captcha tardó > 120s para captchaId ${captchaId}`);
}

export async function getBalance(): Promise<number | null> {
  const apiKey = config.get('twoCaptchaApiKey');
  if (!apiKey) return null;
  try {
    const res = await axios.get<ResultResponse>(
      `https://2captcha.com/res.php?key=${apiKey}&action=getbalance&json=1`,
      { timeout: 5000 }
    );
    if (res.data.status === 1) {
      return Number(res.data.request);
    }
    return null;
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
