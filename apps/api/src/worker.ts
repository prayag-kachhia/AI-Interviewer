import type { Job } from './generated/prisma/client';
import {
  JOB_TYPES,
  SESSION_SWEEP_INTERVAL_MS,
  processNextJob,
  enqueueDailyRetentionPurge,
  enqueuePeriodicSessionSweep,
} from './services/job-queue.service';
import { handleSessionEnded } from './services/feedback.service';
import { handleInsightsRefresh } from './services/insights.service';
import { purgeExpiredSessions, purgeCompletedJobs } from './services/retention.service';
import { sweepExpiredLiveSessions } from './services/session.service';
import { handleGithubAnalyze } from './services/github.service';

const IDLE_POLL_MS = 1000;

export async function handleJob(job: Job): Promise<void> {
  switch (job.type) {
    case JOB_TYPES.SESSION_ENDED:
      await handleSessionEnded(job);
      break;
    case JOB_TYPES.SESSION_SWEEP: {
      const result = await sweepExpiredLiveSessions();
      console.log(`[session-sweep] ended ${result.endedCount} expired live sessions`);
      break;
    }
    case JOB_TYPES.INSIGHTS_REFRESH:
      await handleInsightsRefresh(job);
      break;
    case JOB_TYPES.RETENTION_PURGE: {
      const sessionsResult = await purgeExpiredSessions();
      const jobsResult = await purgeCompletedJobs();
      console.log(
        `[retention] purged ${sessionsResult.count} expired sessions and ${jobsResult.count} completed jobs`
      );
      break;
    }
    case JOB_TYPES.GITHUB_ANALYZE:
      await handleGithubAnalyze(job);
      break;
    default:
      throw new Error(`Unknown job type: ${job.type}`);
  }
}

/**
 * Claims and handles jobs until stopped. Several of these can
 * run at once (in the API process and in `bun run worker`); SKIP LOCKED makes
 * sure each job is handled by only one.
 */
export async function runWorker(
  workerId: string,
  signal?: AbortSignal,
  jobType?: string
): Promise<void> {
  console.log(`[${workerId}] waiting for jobs${jobType ? ` of type ${jobType}` : ''}`);
  let lastScheduledDate: string | undefined;
  let lastSweepWindow: number | undefined;
  while (!signal?.aborted) {
    const now = new Date();
    const scheduledDate = now.toISOString().slice(0, 10);

    if (scheduledDate !== lastScheduledDate) {
      try {
        await enqueueDailyRetentionPurge(now);
        lastScheduledDate = scheduledDate;
      } catch (error) {
        console.error(`[${workerId}] failed to enqueue daily retention purge:`, error);
      }
    }

    const sweepWindow = Math.floor(now.getTime() / SESSION_SWEEP_INTERVAL_MS);
    if (sweepWindow !== lastSweepWindow) {
      try {
        await enqueuePeriodicSessionSweep(now);
        lastSweepWindow = sweepWindow;
      } catch (error) {
        console.error(`[${workerId}] failed to enqueue session sweep:`, error);
      }
    }
    try {
      const job = await processNextJob(
        workerId,
        async (j) => {
          await handleJob(j);
          if (j.type === 'session.ended') {
            console.log(`[${workerId}] feedback written for session ${j.sessionId}`);
          } else if (j.type === 'insights.refresh') {
            console.log(`[${workerId}] insights refreshed for session ${j.sessionId ?? j.id}`);
          } else if (j.type === 'github.analyze') {
            console.log(`[${workerId}] github analysis completed for user ${(j.payload as any)?.userId}`);
          }
        },
        jobType
      );
      if (job) {
        continue;
      }
    } catch (error) {
      console.error(`[${workerId}] job failed:`, error);
    }
    await new Promise((resolve) => setTimeout(resolve, IDLE_POLL_MS));
  }
}

// Entry point for `bun run worker`. Vitest's module runner never sets import.meta.main,
// so this guard is excluded from coverage (docs/testing/coverage.md lists it).
/* v8 ignore start -- @preserve */
if (import.meta.main) {
  runWorker(`worker-${process.pid}`);
}
/* v8 ignore stop -- @preserve */
