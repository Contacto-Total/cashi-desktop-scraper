/**
 * Cliente HTTP al backend Java (web-service-cashi).
 *
 * Endpoints usados:
 *  POST /api/v1/osiptel/jobs/claim   - reclama N PENDING como IN_PROGRESS
 *  POST /api/v1/osiptel/internal/callback - reporta resultado
 *  GET  /api/v1/osiptel/jobs/ping    - liveness del backend
 *
 * Auth: header X-Worker-Token.
 */
import axios, { AxiosInstance, AxiosError } from 'axios';
import { config } from './config.js';
import { getLogger } from './logger.js';
import type { OsiptelJob, OsiptelResult } from '../shared/types.js';

let http: AxiosInstance | null = null;

function client(): AxiosInstance {
  if (http) return http;
  http = axios.create({
    baseURL: config.get('backendUrl'),
    timeout: 30000,
    headers: { 'X-Worker-Token': config.get('workerToken') },
  });
  return http;
}

/** Fuerza recrear el cliente HTTP tras cambio de config. */
export function resetClient(): void {
  http = null;
}

export interface ClaimRequest {
  workerId: string;
  limit: number;
}

export interface ClaimResponse {
  jobs: OsiptelJob[];
}

export async function claimJobs(req: ClaimRequest): Promise<OsiptelJob[]> {
  try {
    const res = await client().post<ClaimResponse>('/api/v1/osiptel/jobs/claim', req);
    return res.data.jobs ?? [];
  } catch (err) {
    const log = getLogger();
    if (err instanceof AxiosError) {
      const status = err.response?.status;
      // 423 = locked por sign-off legal; lo manejamos silenciosamente porque es esperado
      if (status === 423) {
        log.warn({ status }, 'backend lockeado por legal-review.signed-off=false');
        return [];
      }
      log.warn({ status, msg: err.message }, 'claimJobs failed');
    } else {
      log.warn({ err }, 'claimJobs unexpected error');
    }
    return [];
  }
}

export async function reportResult(result: OsiptelResult): Promise<boolean> {
  try {
    await client().post('/api/v1/osiptel/internal/callback', result);
    return true;
  } catch (err) {
    const log = getLogger();
    if (err instanceof AxiosError) {
      log.warn({ status: err.response?.status, msg: err.message, validationId: result.validationId }, 'reportResult failed');
    } else {
      log.warn({ err, validationId: result.validationId }, 'reportResult unexpected error');
    }
    return false;
  }
}

export async function ping(): Promise<boolean> {
  try {
    await client().get('/api/v1/osiptel/jobs/ping', { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
