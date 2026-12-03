
import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'crypto';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)(
  'VM-6 — retention purge (needs TEST_DATABASE_URL)',
  () => {
    let prisma: typeof import('../db').default;
    let purgeExpiredSessions: typeof import('../services/retention.service').purgeExpiredSessions;
    let purgeCompletedJobs: typeof import('../services/retention.service').purgeCompletedJobs;
    let sessionService: typeof import('../services/session.service');
    let queueService: typeof import('../services/job-queue.service');

    const runId = randomUUID().slice(0, 8);
    let userId: string;
    let oldSessionId: string;
    let recentSessionId: string;
    let keptSessionId: string;
    let purgeNow: Date;
    const extraJobIds: string[] = [];
    const extraSessionIds: string[] = [];

    beforeAll(async () => {
      process.env.DATABASE_URL = TEST_DATABASE_URL;

      prisma = (await import('../db')).default;
      ({ purgeExpiredSessions, purgeCompletedJobs } = await import('../services/retention.service'));
      sessionService = await import('../services/session.service');
      queueService = await import('../services/job-queue.service');

      const user = await prisma.user.create({
        data: {
          name: 'Retention Test',
          email: `retention-${runId}@example.com`,
        },
      });

      userId = user.id;

      purgeNow = new Date();
      const oldDate = new Date(purgeNow.getTime() - 31 * 24 * 60 * 60 * 1000);
      const recentDate = new Date(purgeNow.getTime() - 10 * 24 * 60 * 60 * 1000);

      const oldSession = await prisma.session.create({
        data: {
          userId,
          role: 'software-engineer',
          status: 'ENDED',
          endedAt: oldDate,
          turns: {
            create: {
              turnIndex: 1,
              speaker: 'CANDIDATE',
              text: 'Old interview',
              timestampSec: 10,
            },
          },
          feedback: {
            create: { status: 'ready' },
          },
          jobs: {
            create: { type: 'session.ended' },
          },
        },
      });

      oldSessionId = oldSession.id;

      const recentSession = await prisma.session.create({
        data: {
          userId,
          role: 'software-engineer',
          status: 'ENDED',
          endedAt: recentDate,
        },
      });

      recentSessionId = recentSession.id;

      const keptSession = await prisma.session.create({
        data: {
            userId,
            role: 'software-engineer',
            status: 'ENDED',
            endedAt: oldDate,
            keep: true,
        },
      });

      keptSessionId = keptSession.id;
    });

    afterAll(async () => {
      if (extraJobIds.length > 0) {
        await prisma.job.deleteMany({ where: { id: { in: extraJobIds } } });
      }
      if (extraSessionIds.length > 0) {
        await prisma.job.deleteMany({ where: { sessionId: { in: extraSessionIds } } });
        await prisma.session.deleteMany({ where: { id: { in: extraSessionIds } } });
      }
      await prisma.user.deleteMany({ where: { id: userId } });
      await prisma.$disconnect();
    });

    it('deletes expired unkept sessions and preserves recent and kept sessions', async () => {
      const result = await purgeExpiredSessions(purgeNow);

      expect(result.count).toBe(1);

      expect(
        await prisma.session.findUnique({ where: { id: oldSessionId } })
      ).toBeNull();

      expect(
        await prisma.session.findUnique({ where: { id: recentSessionId } })
      ).not.toBeNull();

      expect(
        await prisma.session.findUnique({ where: { id: keptSessionId } })
      ).not.toBeNull();

      expect(await prisma.turn.count({ where: { sessionId: oldSessionId } })).toBe(0);
      expect(await prisma.feedback.count({ where: { sessionId: oldSessionId } })).toBe(0);
      expect(await prisma.job.count({ where: { sessionId: oldSessionId } })).toBe(0);
    });

    it('purges completed jobs older than 30 days while keeping recent completed and non-completed jobs', async () => {
      const now = new Date();
      const oldDate = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
      const recentDate = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

      const oldCompleted = await prisma.job.create({
        data: { type: `test.${runId}.old-completed`, status: 'completed', createdAt: oldDate },
      });
      // Bypass @updatedAt auto-timestamp to simulate a job completed 31 days ago.
      await prisma.$executeRaw`UPDATE jobs SET "updatedAt" = ${oldDate} WHERE id = ${oldCompleted.id}`;

      const recentCompleted = await prisma.job.create({
        data: { type: `test.${runId}.recent-completed`, status: 'completed', createdAt: recentDate },
      });
      await prisma.$executeRaw`UPDATE jobs SET "updatedAt" = ${recentDate} WHERE id = ${recentCompleted.id}`;

      const oldPending = await prisma.job.create({
        data: { type: `test.${runId}.old-pending`, status: 'pending', createdAt: oldDate },
      });
      await prisma.$executeRaw`UPDATE jobs SET "updatedAt" = ${oldDate} WHERE id = ${oldPending.id}`;

      const oldProcessing = await prisma.job.create({
        data: { type: `test.${runId}.old-processing`, status: 'processing', createdAt: oldDate },
      });
      await prisma.$executeRaw`UPDATE jobs SET "updatedAt" = ${oldDate} WHERE id = ${oldProcessing.id}`;

      const oldFailed = await prisma.job.create({
        data: { type: `test.${runId}.old-failed`, status: 'failed', createdAt: oldDate },
      });
      await prisma.$executeRaw`UPDATE jobs SET "updatedAt" = ${oldDate} WHERE id = ${oldFailed.id}`;

      extraJobIds.push(
        oldCompleted.id,
        recentCompleted.id,
        oldPending.id,
        oldProcessing.id,
        oldFailed.id
      );

      const firstPass = await purgeCompletedJobs(now);
      expect(firstPass.count).toBeGreaterThanOrEqual(1);
      expect(await prisma.job.findUnique({ where: { id: oldCompleted.id } })).toBeNull();
      expect(await prisma.job.findUnique({ where: { id: recentCompleted.id } })).not.toBeNull();
      expect(await prisma.job.findUnique({ where: { id: oldPending.id } })).not.toBeNull();
      expect(await prisma.job.findUnique({ where: { id: oldProcessing.id } })).not.toBeNull();
      expect(await prisma.job.findUnique({ where: { id: oldFailed.id } })).not.toBeNull();

      // Idempotent second pass
      const secondPass = await purgeCompletedJobs(now);
      expect(secondPass.count).toBe(0);
    });

    it('sweeps expired LIVE sessions concurrently without duplicate session.ended jobs and keeps endSession concurrency-safe', async () => {
      const now = new Date();
      const expiredStart = new Date(now.getTime() - 25 * 60 * 1000);
      const activeStart = new Date(now.getTime() - 5 * 60 * 1000);

      const abandoned = await prisma.session.create({
        data: {
          userId,
          role: 'software-engineer',
          status: 'LIVE',
          startedAt: expiredStart,
        },
      });
      const active = await prisma.session.create({
        data: {
          userId,
          role: 'software-engineer',
          status: 'LIVE',
          startedAt: activeStart,
        },
      });
      const concurrentEndTarget = await prisma.session.create({
        data: {
          userId,
          role: 'software-engineer',
          status: 'LIVE',
          startedAt: activeStart,
        },
      });
      extraSessionIds.push(abandoned.id, active.id, concurrentEndTarget.id);

      const [sweepA, sweepB] = await Promise.all([
        sessionService.sweepExpiredLiveSessions(now),
        sessionService.sweepExpiredLiveSessions(now),
      ]);

      expect(sweepA.endedCount + sweepB.endedCount).toBe(1);
      expect(await prisma.session.findUniqueOrThrow({ where: { id: abandoned.id } })).toMatchObject({
        status: 'ENDED',
      });
      expect(await prisma.session.findUniqueOrThrow({ where: { id: active.id } })).toMatchObject({
        status: 'LIVE',
      });
      expect(await prisma.job.count({ where: { sessionId: abandoned.id, type: 'session.ended' } })).toBe(1);
      expect(await prisma.job.count({ where: { sessionId: active.id } })).toBe(0);

      const [end1, end2] = await Promise.all([
        sessionService.endSession(concurrentEndTarget.id, userId),
        sessionService.endSession(concurrentEndTarget.id, userId),
      ]);
      expect(end1.status).toBe('ENDED');
      expect(end2.status).toBe('ENDED');
      expect(
        await prisma.job.count({ where: { sessionId: concurrentEndTarget.id, type: 'session.ended' } })
      ).toBe(1);

      const sweepWindowTime = new Date('2099-01-01T00:02:00.000Z');
      await Promise.all([
        queueService.enqueuePeriodicSessionSweep(sweepWindowTime),
        queueService.enqueuePeriodicSessionSweep(sweepWindowTime),
      ]);
      const expectedWindow = new Date(
        Math.floor(sweepWindowTime.getTime() / queueService.SESSION_SWEEP_INTERVAL_MS) *
          queueService.SESSION_SWEEP_INTERVAL_MS
      ).toISOString();
      const createdSweeps = await prisma.job.findMany({
        where: {
          type: queueService.JOB_TYPES.SESSION_SWEEP,
          payload: { path: ['scheduledWindow'], equals: expectedWindow },
        },
      });
      expect(createdSweeps).toHaveLength(1);
      extraJobIds.push(createdSweeps[0]!.id);

      // Mark the earlier sweep job completed so the cross-boundary test verifies
      // serialization across 5-minute windows rather than hitting the pending guard.
      await queueService.completeJob(createdSweeps[0]!.id);

      // Cross-boundary concurrency test: different 5-minute windows still produce 1 sweep job
      const boundaryA = new Date('2099-02-01T10:04:59.999Z');
      const boundaryB = new Date('2099-02-01T10:05:00.001Z');
      await Promise.all([
        queueService.enqueuePeriodicSessionSweep(boundaryA),
        queueService.enqueuePeriodicSessionSweep(boundaryB),
      ]);
      const windowA = new Date(
        Math.floor(boundaryA.getTime() / queueService.SESSION_SWEEP_INTERVAL_MS) *
          queueService.SESSION_SWEEP_INTERVAL_MS
      ).toISOString();
      const windowB = new Date(
        Math.floor(boundaryB.getTime() / queueService.SESSION_SWEEP_INTERVAL_MS) *
          queueService.SESSION_SWEEP_INTERVAL_MS
      ).toISOString();
      const boundarySweeps = await prisma.job.findMany({
        where: {
          type: queueService.JOB_TYPES.SESSION_SWEEP,
          OR: [
            { payload: { path: ['scheduledWindow'], equals: windowA } },
            { payload: { path: ['scheduledWindow'], equals: windowB } },
          ],
        },
      });
      expect(boundarySweeps).toHaveLength(1);
      extraJobIds.push(boundarySweeps[0]!.id);

      // Direct race between endSession and sweepExpiredLiveSessions on Postgres
      const raceSession = await prisma.session.create({
        data: {
          userId,
          role: 'software-engineer',
          status: 'LIVE',
          startedAt: expiredStart,
        },
      });
      extraSessionIds.push(raceSession.id);

      const [raceEnd, raceSweep] = await Promise.all([
        sessionService.endSession(raceSession.id, userId),
        sessionService.sweepExpiredLiveSessions(now),
      ]);
      expect(raceEnd.status).toBe('ENDED');
      expect(raceSweep.endedCount).toBeLessThanOrEqual(1);
      expect(
        await prisma.job.count({ where: { sessionId: raceSession.id, type: 'session.ended' } })
      ).toBe(1);

      // addTurn rejects after session ends and respects row lock serialization
      await expect(
        sessionService.addTurn(raceSession.id, userId, 'CANDIDATE', 'Late turn after end')
      ).rejects.toThrow(sessionService.SessionEndedError);
      expect(await prisma.turn.count({ where: { sessionId: raceSession.id } })).toBe(0);
    });
  }
);
