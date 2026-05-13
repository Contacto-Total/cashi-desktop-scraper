/**
 * Loop principal: cada N segundos pide jobs al backend y los procesa.
 *
 * - Si está pausado (config.paused), no pide jobs.
 * - Si la config no está completa (backendUrl, workerToken), espera.
 * - Si recibe N jobs, los procesa secuencialmente (1 a la vez).
 * - El intervalo aplica ENTRE batches, no entre jobs (los jobs ocurren ASAP).
 */
import { claimJobs } from '../api-client.js';
import { processJob } from './runner.js';
import { config } from '../config.js';
import { getLogger } from '../logger.js';
import { setAppStatus } from '../status.js';

let running = false;
let stopped = false;
let stats = {
  completedToday: 0,
  failedToday: 0,
  lastJobAt: null as string | null,
  lastError: null as string | null,
};

let resetTimer: NodeJS.Timeout | null = null;

export function startPolling(): void {
  if (running) return;
  running = true;
  stopped = false;
  scheduleStatsReset();
  void loop();
}

export function stopPolling(): void {
  stopped = true;
  running = false;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
}

async function loop(): Promise<void> {
  const log = getLogger();
  while (!stopped) {
    try {
      if (config.get('paused')) {
        setAppStatus({ paused: true, connected: true });
        await sleep(5_000);
        continue;
      }
      if (!config.isReady()) {
        setAppStatus({ paused: false, connected: false });
        await sleep(10_000);
        continue;
      }

      const jobs = await claimJobs({
        workerId: config.get('workerId'),
        limit: config.get('jobsPerClaim'),
      });

      setAppStatus({
        paused: false,
        connected: true,
        jobsCompletedToday: stats.completedToday,
        jobsFailedToday: stats.failedToday,
        lastJobAt: stats.lastJobAt,
        lastError: stats.lastError,
      });

      if (jobs.length === 0) {
        await sleep(config.get('pollIntervalMs'));
        continue;
      }

      log.info({ jobsCount: jobs.length }, 'jobs claimed, processing');
      for (const job of jobs) {
        if (stopped) break;
        try {
          await processJob(job);
          stats.completedToday++;
          stats.lastJobAt = new Date().toISOString();
        } catch (err) {
          stats.failedToday++;
          stats.lastError = err instanceof Error ? err.message : String(err);
          log.error({ validationId: job.validationId, err: stats.lastError }, 'job processing crashed');
        }
        setAppStatus({
          paused: false,
          connected: true,
          jobsCompletedToday: stats.completedToday,
          jobsFailedToday: stats.failedToday,
          lastJobAt: stats.lastJobAt,
          lastError: stats.lastError,
        });
      }
    } catch (err) {
      log.error({ err: err instanceof Error ? err.message : String(err) }, 'poller loop error');
      await sleep(15_000);
    }
  }
}

/** Resetea contadores diarios a medianoche local. */
function scheduleStatsReset(): void {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  const msUntilMidnight = tomorrow.getTime() - now.getTime();

  resetTimer = setTimeout(() => {
    stats.completedToday = 0;
    stats.failedToday = 0;
    scheduleStatsReset();
  }, msUntilMidnight);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
