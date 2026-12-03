import prisma from '../db';

export const RETENTION_DAYS = 30;
export const COMPLETED_JOB_RETENTION_DAYS = RETENTION_DAYS;

function getRetentionCutoff(days: number, now: Date): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export async function purgeExpiredSessions(now: Date = new Date()) {
  const cutoff = getRetentionCutoff(RETENTION_DAYS, now);

  return prisma.session.deleteMany({
    where: {
      status: 'ENDED',
      keep: false,
      endedAt: {
        lt: cutoff,
      },
    },
  });
}

/**
 * Deletes completed job queue rows older than 30 days.
 * Active, pending, and failed jobs are preserved, and session `keep` protections remain untouched.
 */
export async function purgeCompletedJobs(now: Date = new Date()) {
  const cutoff = getRetentionCutoff(COMPLETED_JOB_RETENTION_DAYS, now);

  return prisma.job.deleteMany({
    where: {
      status: 'completed',
      updatedAt: {
        lt: cutoff,
      },
    },
  });
}