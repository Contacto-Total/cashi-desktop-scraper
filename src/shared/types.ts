/**
 * Tipos compartidos entre main process y renderer.
 * Coinciden con los DTOs del backend Java (cashi-osiptel-worker contract).
 */

export type DocumentType = 'DNI' | 'CE' | 'PASAPORTE' | 'RUC';

export type OperatorCode = 'CLARO' | 'MOVISTAR' | 'ENTEL' | 'BITEL' | 'OTRO';

export type CheckStatus =
  | 'OK'
  | 'NOT_FOUND'
  | 'CAPTCHA_FAIL'
  | 'BANNED'
  | 'ERROR';

/** Línea devuelta por el portal Osiptel para un DNI. */
export interface OsiptelLine {
  phonePrefix: string;   // 5 dígitos visibles, p.ej. "97851"
  operator: OperatorCode;
  modality: string | null;
}

/** Job que el Electron app reclama del backend. */
export interface OsiptelJob {
  validationId: number;
  dni: string;          // plaintext - no se persiste localmente
  dniType: DocumentType;
}

/** Resultado que el Electron app envía de vuelta al backend. */
export interface OsiptelResult {
  validationId: number;
  workerId: string;
  resultStatus: CheckStatus;
  lines: OsiptelLine[] | null;
  latencyMs: number;
  captchaAttempts: number;
  httpStatus: number;
  errorDetail?: string | null;
}

/** Estado para la UI. */
export interface AppStatus {
  connected: boolean;
  paused: boolean;
  workerId: string;
  jobsCompletedToday: number;
  jobsFailedToday: number;
  lastJobAt: string | null;
  lastError: string | null;
}
