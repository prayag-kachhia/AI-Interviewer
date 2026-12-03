import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  pdfGetTextMock,
  pdfDestroyMock,
  PDFParseMock,
  geminiGenerateContentMock,
  supabaseAdminGetUserMock,
} = vi.hoisted(() => {
  const getText = vi.fn();
  const destroy = vi.fn();
  return {
    pdfGetTextMock: getText,
    pdfDestroyMock: destroy,
    PDFParseMock: vi.fn().mockImplementation(function () {
      return {
        getText,
        destroy,
      };
    }),
    geminiGenerateContentMock: vi.fn(),
    supabaseAdminGetUserMock: vi.fn(),
  };
});

vi.mock('pdf-parse', () => ({
  PDFParse: PDFParseMock,
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function () {
    return {
      models: {
        generateContent: geminiGenerateContentMock,
      },
    };
  }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      admin: {
        getUserById: supabaseAdminGetUserMock,
      },
      getUser: vi.fn(),
    },
  })),
}));

vi.mock('../db', () => ({
  default: {
    user: {
      count: vi.fn(),
      findUnique: vi.fn(),
    },
    session: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    turn: {
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
    feedback: {
      count: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    improvementPlan: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    githubProfile: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    job: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
  },
}));

import prisma from '../db';
import {
  extractTextFromPdfBuffer,
  InvalidPdfError,
  isPdfBuffer,
} from '../services/pdf.service';
import { purgeExpiredSessions, RETENTION_DAYS } from '../services/retention.service';
import {
  MAX_ATTEMPTS,
  enqueueJob,
  calculateRateLimitRetryAt,
  isTransientError,
  processNextJob,
  enqueueDailyRetentionPurge,
} from '../services/job-queue.service';
import { getPlatformStats } from '../services/admin.service';
import { extractJobKeywords, scoreKeywordResumeMatch } from '../services/resume-match.keywords';
import { matchResumeWithJobDescription } from '../services/resume-match.service';
import { calculateResumeMatchOverallScore } from '@interview/contracts';
import {
  buildInsightsPrompt,
  enrichPlanRecord,
  refreshInsightsForUser,
  updateRoadmapProgress,
} from '../services/insights.service';
import {
  analyzeUserContributions,
  GitHubUserNotFoundError,
  handleGithubAnalyze,
  isEligibleForDailyGithubRefresh,
  maybeEnqueueGithubAnalysis,
  triggerGithubAnalysisIfLinked,
} from '../services/github.service';
import {
  addTurn,
  endSession,
  InvalidEndReasonError,
  SessionEndedError,
  SessionExpiredError,
  TurnTextTooLongError,
  TypedAiTurnError,
  validateEndReason,
} from '../services/session.service';
import { evaluateTranscript } from '../services/evaluator.service';
import { getRubric } from '../services/rubrics';
import {
  handleSessionEnded,
  mergeEvaluatorUsage,
  mergeNextQuestionUsage,
} from '../services/feedback.service';
import { generateNextQuestion, InterviewerTimeoutError } from '../services/interviewer.service';
import { extractResumeHeuristically } from '../services/heuristic.service';
import { AppError, getUserResourceOr404, NotFoundError } from '../errors';

describe('White-Box Unit Tests — Core API Services (TS-2 / TS-4)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  describe('pdf.service.ts', () => {
    it('detects PDF magic headers with isPdfBuffer', () => {
      expect(isPdfBuffer(Buffer.from('%PDF-1.4\nbody'))).toBe(true);
      expect(isPdfBuffer(Buffer.from('not-a-pdf'))).toBe(false);
    });

    it('throws InvalidPdfError immediately when buffer lacks %PDF- header', async () => {
      await expect(extractTextFromPdfBuffer(Buffer.from('plain text'))).rejects.toThrow(
        InvalidPdfError
      );
      await expect(extractTextFromPdfBuffer(Buffer.from('plain text'))).rejects.toThrow(
        'Only PDF files are supported'
      );
      expect(PDFParseMock).not.toHaveBeenCalled();
    });

    it('extracts and cleans CRLF newlines, page counters, blank lines, and spaces from buffer', async () => {
      pdfGetTextMock.mockResolvedValue({
        text: 'Hello\r\n-- 1 of 3 --\r\n\r\n\r\n\r\nWorld\t\t  Developer  ',
      });
      pdfDestroyMock.mockResolvedValue(undefined);

      const text = await extractTextFromPdfBuffer(Buffer.from('%PDF-1.4'));

      expect(text).toBe('Hello\n\nWorld Developer');
      expect(pdfDestroyMock).toHaveBeenCalledTimes(1);
    });

    it('returns empty string when extracted PDF text is empty', async () => {
      pdfGetTextMock.mockResolvedValue({ text: '' });
      pdfDestroyMock.mockResolvedValue(undefined);

      const text = await extractTextFromPdfBuffer(Buffer.from('%PDF-empty'));
      expect(text).toBe('');
      expect(pdfDestroyMock).toHaveBeenCalledTimes(1);
    });

    it('throws InvalidPdfError without calling destroy if PDFParse constructor fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      PDFParseMock.mockImplementationOnce(function () {
        throw new Error('corrupt header');
      });

      await expect(extractTextFromPdfBuffer(Buffer.from('%PDF-bad'))).rejects.toThrow(
        InvalidPdfError
      );
      expect(pdfDestroyMock).not.toHaveBeenCalled();
    });

    it('throws InvalidPdfError and still calls destroy when getText fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      pdfGetTextMock.mockRejectedValueOnce(new Error('stream broken'));

      await expect(extractTextFromPdfBuffer(Buffer.from('%PDF-bad2'))).rejects.toThrow(
        InvalidPdfError
      );
      expect(pdfDestroyMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('retention.service.ts', () => {
    it('deletes unkept ENDED sessions older than RETENTION_DAYS using explicit and default now', async () => {
      (prisma.session.deleteMany as any).mockResolvedValue({ count: 3 });

      const now = new Date('2026-06-01T12:00:00.000Z');
      const expectedCutoff = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

      const res1 = await purgeExpiredSessions(now);
      expect(res1).toEqual({ count: 3 });
      expect(prisma.session.deleteMany).toHaveBeenCalledWith({
        where: {
          status: 'ENDED',
          keep: false,
          endedAt: { lt: expectedCutoff },
        },
      });

      await purgeExpiredSessions();
      expect(prisma.session.deleteMany).toHaveBeenCalledTimes(2);
    });
  });

  describe('job-queue.service.ts', () => {
    it('enqueues jobs with and without optional sessionId, payload, and availableAt', async () => {
      (prisma.job.create as any).mockResolvedValue({ id: 'j-1' });
      const future = new Date('2026-06-02T00:00:00Z');

      await enqueueJob({
        type: 'session.ended',
        sessionId: 'sess-1',
        payload: { k: 'v' },
        availableAt: future,
      });
      expect(prisma.job.create).toHaveBeenCalledWith({
        data: {
          type: 'session.ended',
          sessionId: 'sess-1',
          payload: { k: 'v' },
          availableAt: future,
        },
      });

      await enqueueJob({ type: 'retention.purge' });
      expect(prisma.job.create).toHaveBeenLastCalledWith({
        data: {
          type: 'retention.purge',
          sessionId: null,
          payload: {},
        },
      });
    });

    it('calculateRateLimitRetryAt: returns future resetAt timestamp verbatim (TS-4 P1)', () => {
      const now = new Date('2026-06-01T00:00:00.000Z');
      const future = new Date('2026-06-01T00:01:15.000Z');
      expect(calculateRateLimitRetryAt(future, 1, now)).toBe(future);
    });

    it('calculateRateLimitRetryAt: computes bounded exponential backoff for past/invalid/undefined resetAt and default now (TS-4 P2)', () => {
      const now = new Date('2026-06-01T00:00:00.000Z');
      const past = new Date('2026-05-31T23:59:00.000Z');
      const invalidDate = new Date('invalid');

      expect(calculateRateLimitRetryAt(past, 1, now).getTime()).toBe(now.getTime() + 30_000);
      expect(calculateRateLimitRetryAt(invalidDate, 2, now).getTime()).toBe(now.getTime() + 60_000);
      expect(calculateRateLimitRetryAt(undefined, 3, now).getTime()).toBe(now.getTime() + 120_000);
      expect(calculateRateLimitRetryAt(undefined, 10, now).getTime()).toBe(now.getTime() + 300_000);
      expect(calculateRateLimitRetryAt(undefined, 1).getTime()).toBeGreaterThan(Date.now() + 25_000);
    });

    it('isTransientError: classifies numeric HTTP status and statusCode (TS-4 P1)', () => {
      expect(isTransientError({ status: 429 })).toBe(true);
      expect(isTransientError({ status: 500 })).toBe(true);
      expect(isTransientError({ statusCode: 599 })).toBe(true);
      expect(isTransientError({ status: 400 })).toBe(false);
      expect(isTransientError({ statusCode: 600 })).toBe(false);
    });

    it('isTransientError: classifies non-Error string values via regex status codes (TS-4 P2)', () => {
      expect(isTransientError('upstream failed with 429')).toBe(true);
      expect(isTransientError('server returned 503')).toBe(true);
      expect(isTransientError('code 5000')).toBe(false);
    });

    it('isTransientError: classifies Error messages containing transient network/timeout keywords (TS-4 P4)', () => {
      expect(isTransientError(new Error('Request timed out'))).toBe(true);
      expect(isTransientError(new Error('Gateway timeout'))).toBe(true);
      expect(isTransientError(new Error('Operation aborted'))).toBe(true);
      expect(isTransientError(new Error('read ECONNRESET'))).toBe(true);
      expect(isTransientError(new Error('connect ECONNREFUSED'))).toBe(true);
      expect(isTransientError(new Error('RESOURCE_EXHAUSTED quota'))).toBe(true);
      expect(isTransientError(new Error('Service UNAVAILABLE'))).toBe(true);
      expect(isTransientError(new Error('DEADLINE_EXCEEDED'))).toBe(true);
    });

    it('isTransientError: returns false for permanent Error messages (TS-4 P5)', () => {
      expect(isTransientError(new Error('Invalid JSON schema'))).toBe(false);
    });

    it('processes claimed jobs across empty queue, success, transient rate-limit, transient network, and permanent failure', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const mockTx = {
        $executeRaw: vi.fn().mockResolvedValue(0),
        $queryRaw: vi.fn(),
      };
      (prisma.$transaction as any).mockImplementation(async (fn: any) => fn(mockTx));
      (prisma.job.update as any).mockResolvedValue({});

      // 1. No pending job
      mockTx.$queryRaw.mockResolvedValueOnce([]);
      await expect(processNextJob('w1', async () => {})).resolves.toBeNull();

      // 2. Success path
      const okJob = { id: 'j-ok', type: 'session.ended', attempts: 1 } as any;
      mockTx.$queryRaw.mockResolvedValueOnce([okJob]);
      await expect(processNextJob('w1', async () => {})).resolves.toEqual(okJob);
      expect(prisma.job.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'j-ok' },
          data: expect.objectContaining({ status: 'completed' }),
        })
      );

      // 3. Transient rate-limit error (< MAX_ATTEMPTS)
      const rlJob = { id: 'j-rl', type: 'github.analyze', attempts: 1 } as any;
      mockTx.$queryRaw.mockResolvedValueOnce([rlJob]);
      const resetAt = new Date(Date.now() + 60_000);
      const rlErr = Object.assign(new Error('rate limited'), {
        name: 'GitHubRateLimitError',
        status: 429,
        resetAt,
      });
      await expect(
        processNextJob('w1', async () => {
          throw rlErr;
        })
      ).resolves.toBeNull();
      expect(prisma.job.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'j-rl' },
          data: expect.objectContaining({ status: 'pending', availableAt: resetAt }),
        })
      );

      // 4. Transient non-rate-limit error (< MAX_ATTEMPTS)
      const netJob = { id: 'j-net', type: 'insights.refresh', attempts: 2 } as any;
      mockTx.$queryRaw.mockResolvedValueOnce([netJob]);
      await expect(
        processNextJob('w1', async () => {
          throw new Error('connect ECONNRESET');
        })
      ).resolves.toBeNull();

      // 5. Permanent non-Error string failure -> failJob + rethrow
      const failJobRow = { id: 'j-fail', type: 'session.ended', attempts: MAX_ATTEMPTS } as any;
      mockTx.$queryRaw.mockResolvedValueOnce([failJobRow]);
      await expect(
        processNextJob('w1', async () => {
          throw 'bad payload string';
        })
      ).rejects.toBe('bad payload string');
      expect(prisma.job.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'j-fail' },
          data: expect.objectContaining({ status: 'failed', lastError: 'bad payload string' }),
        })
      );
    });

    it('enqueues daily retention purge once per UTC day and skips duplicate creation', async () => {
      const tx = {
        $queryRaw: vi.fn().mockResolvedValue([{ locked: 1 }]),
        job: {
          findFirst: vi.fn(),
          create: vi.fn(),
        },
      };
      (prisma.$transaction as any).mockImplementation(async (fn: any) => fn(tx));

      tx.job.findFirst.mockResolvedValueOnce({ id: 'existing-purge' });
      await enqueueDailyRetentionPurge(new Date('2026-06-15T10:00:00Z'));
      expect(tx.job.create).not.toHaveBeenCalled();

      tx.job.findFirst.mockResolvedValueOnce(null);
      await enqueueDailyRetentionPurge();
      expect(tx.job.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('admin.service.ts', () => {
    it('handles custom fallback role names and skips falsy role entries in getPlatformStats', async () => {
      (prisma.user.count as any).mockResolvedValue(4);
      const refDate = new Date('2026-06-15T12:00:00.000Z');
      (prisma.session.findMany as any)
        .mockResolvedValueOnce([
          { startedAt: new Date('2026-06-15T09:00:00.000Z') },
          { startedAt: new Date('2026-06-15T10:00:00.000Z') },
          { startedAt: new Date('2020-01-01T00:00:00.000Z') }, // out of 14-day window
        ])
        .mockResolvedValueOnce([
          { role: '', feedback: { scores: [{ category: 'Tech', score: 4 }] } },
          { role: 'custom-ml-engineer', feedback: { scores: [{ category: 'Tech', score: 4 }] } },
          { role: 'backend-developer', feedback: { scores: null } },
        ]);
      (prisma.feedback.count as any).mockResolvedValueOnce(2).mockResolvedValueOnce(1);

      const stats = await getPlatformStats(refDate);
      const customRole = stats.averageScoresByRole.find((r) => r.role === 'custom-ml-engineer');
      expect(customRole).toEqual({
        role: 'custom-ml-engineer',
        roleLabel: 'Custom Ml Engineer',
        averageScore: 4,
        sessionCount: 1,
      });
      const dayEntry = stats.interviewsPast14Days.find((d) => d.date === '2026-06-15');
      expect(dayEntry?.count).toBe(2);
    });
  });

  describe('resume-match & contracts scoring', () => {
    it('extracts keywords cleanly for empty JDs, deduplicated skills/terms, and all keyword lookup paths', () => {
      expect(extractJobKeywords('')).toEqual({ skills: [], terms: [], all: [] });

      const kw = extractJobKeywords(
        'Telemetry pipelines telemetry instrumentation observability instrumentation react React'
      );
      expect(kw.skills).toContain('React');
      expect(kw.terms).toContain('Telemetry');
      expect(kw.terms).toContain('Instrumentation');

      const makeProfile = (
        overrides: Partial<{
          name: string;
          email: string;
          phone: string;
          summary: string;
          education: string[];
          skills: string[];
          projects: string[];
          experience: string[];
          certifications: string[];
          achievements: string[];
          languages: string[];
        }> = {}
      ) => ({
        name: 'Candidate',
        email: '',
        phone: '',
        summary: '',
        education: [],
        skills: [],
        projects: [],
        experience: [],
        certifications: [],
        achievements: [],
        languages: [],
        ...overrides,
      });

      // Fallback when JD has no COMMON_SKILLS (only repeated domain words), matching via profile fields
      const scoreNoSkills = scoreKeywordResumeMatch({
        extractedText: '',
        parsedProfile: makeProfile({
          skills: ['Telemetry'],
          experience: ['Built instrumentation dashboards'],
          projects: ['Cloud observability portal'],
          education: ['Coding Bootcamp Cohort 5'],
          summary: 'Experienced engineer',
        }),
        jobDescription: 'Telemetry telemetry instrumentation instrumentation observability observability',
      });
      expect(scoreNoSkills.source).toBe('keywords');
      expect(scoreNoSkills.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(50);

      // Cert only without degree
      const certOnly = scoreKeywordResumeMatch({
        extractedText: 'AWS Certified Solutions Architect developer',
        parsedProfile: makeProfile({
          certifications: ['AWS Certified Developer'],
        }),
        jobDescription: 'General engineering work',
      });
      expect(certOnly.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(60);

      // Degree + cert with empty JD keywords and existing experience lines
      const degCertExp = scoreKeywordResumeMatch({
        extractedText: 'Bachelor of Science in Computer Science AWS Certified',
        parsedProfile: makeProfile({
          experience: ['Software Engineer'],
        }),
        jobDescription: 'Hi',
      });
      expect(degCertExp.categories.find((c) => c.category === 'Education and credentials')?.score).toBe(90);
      expect(degCertExp.categories.find((c) => c.category === 'Experience relevance')?.score).toBe(60);
    });

    it('falls back when Gemini API key is placeholder or Gemini omits a required category or throws non-Error', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      process.env.GEMINI_API_KEY = 'AIzaSy...short';

      const placeholderRes = await matchResumeWithJobDescription(
        { extractedText: 'TypeScript Node.js developer with Bachelor degree' },
        'Looking for TypeScript Node.js engineer'
      );
      expect(placeholderRes.source).toBe('keywords');

      const missingCatRes = await matchResumeWithJobDescription(
        { extractedText: 'React TypeScript' },
        'React TypeScript role',
        {
          generate: async () => ({
            text: JSON.stringify({
              score: 80,
              categories: [
                { category: 'Skills match', score: 80, comment: 'ok' },
                { category: 'Experience relevance', score: 80, comment: 'ok' },
                { category: 'Keyword coverage', score: 80, comment: 'ok' },
                { category: 'Wrong Category Name', score: 80, comment: 'ok' },
              ],
              matchedKeywords: ['React'],
              missingKeywords: [],
              strengths: ['Strong React'],
              gaps: [],
              suggestions: [],
            }),
          }),
        }
      );
      expect(missingCatRes.source).toBe('keywords');

      const nonErrorRes = await matchResumeWithJobDescription(
        { extractedText: 'Python engineer' },
        'Python engineer',
        {
          generate: async () => {
            throw 'string failure';
          },
        }
      );
      expect(nonErrorRes.source).toBe('keywords');
    });

    it('calculateResumeMatchOverallScore: rejects non-array input with TypeError (TS-4 P1)', () => {
      expect(() => calculateResumeMatchOverallScore(null as any)).toThrow(TypeError);
    });

    it('calculateResumeMatchOverallScore: rejects null/non-object category item with TypeError (TS-4 P2)', () => {
      expect(() => calculateResumeMatchOverallScore([null as any])).toThrow(TypeError);
    });

    it('calculateResumeMatchOverallScore: validates duplicate, NaN, missing, unexpected, and boundary clamping', () => {
      expect(() =>
        calculateResumeMatchOverallScore([
          { category: 'Skills match', score: 80 },
          { category: 'Skills match', score: 70 },
        ])
      ).toThrow('Duplicate category');
      expect(() =>
        calculateResumeMatchOverallScore([{ category: 'Skills match', score: Number.NaN }])
      ).toThrow(TypeError);
      expect(() =>
        calculateResumeMatchOverallScore([{ category: 'Skills match', score: 80 }])
      ).toThrow('Missing required category');
      expect(() =>
        calculateResumeMatchOverallScore([
          { category: 'Skills match', score: 80 },
          { category: 'Experience relevance', score: 80 },
          { category: 'Keyword coverage', score: 80 },
          { category: 'Education and credentials', score: 80 },
          { category: 'Extra', score: 80 },
        ])
      ).toThrow('Unexpected category');

      // Clamping < 0 and > 100
      expect(
        calculateResumeMatchOverallScore([
          { category: 'Skills match', score: 150 },
          { category: 'Experience relevance', score: -20 },
          { category: 'Keyword coverage', score: 50 },
          { category: 'Education and credentials', score: 50 },
        ])
      ).toBe(55); // 0.4*100 + 0.3*0 + 0.2*50 + 0.1*50 = 55
    });
  });

  describe('insights.service.ts', () => {
    it('formats object-wrapped feedback.scores inside buildInsightsPrompt', () => {
      const prompt = buildInsightsPrompt([
        {
          id: 's1',
          userId: 'u1',
          role: 'backend-developer',
          status: 'ENDED',
          feedback: {
            status: 'ready',
            summary: null,
            scores: { scores: [{ category: 'Database', score: 3 }] },
          },
          turns: [{ speaker: 'CANDIDATE', text: 'I use B-Tree indexes.' }],
        } as any,
      ]);
      expect(prompt).toContain('- Database: Score 3/5');
    });

    it('preserves legacy completed flags across refresh, handles fenced JSON, and handles roadmap errors', async () => {
      (prisma.session.findMany as any).mockResolvedValue([
        {
          id: 's1',
          userId: 'u1',
          role: 'backend-developer',
          status: 'ENDED',
          feedback: { status: 'ready', summary: 'ok', scores: null },
          turns: [{ speaker: 'CANDIDATE', text: 'Answer' }],
        },
      ]);
      (prisma.improvementPlan.findUnique as any).mockResolvedValue({
        id: 'p1',
        userId: 'u1',
        plan: [
          { id: 'legacy-item', resourceId: 'dbms-acid-transactions', completed: true },
        ],
      });
      (prisma.improvementPlan.upsert as any).mockImplementation(async ({ create }: any) => ({
        id: 'p1',
        ...create,
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      }));

      const refreshed = await refreshInsightsForUser('u1', {
        generate: async () =>
          '```\n' +
          JSON.stringify({
            topics: [{ topic: 'DBMS', score: 1, summary: 'Needs ACID review' }],
          }) +
          '\n```',
      });

      const enriched = enrichPlanRecord(refreshed);
      expect(enriched.createdAt).toBe('2026-06-01T00:00:00.000Z');
      expect(
        enriched.plan[0].actions.some(
          (a: any) => a.resourceId === 'dbms-acid-transactions' && a.completed === true
        )
      ).toBe(true);

      // Missing plan & missing action errors
      (prisma.improvementPlan.findUnique as any).mockResolvedValueOnce(null);
      await expect(updateRoadmapProgress('u1', 'act-1', true)).rejects.toThrow(NotFoundError);

      (prisma.improvementPlan.findUnique as any).mockResolvedValueOnce({
        id: 'p1',
        userId: 'u1',
        plan: [{ id: 'top-legacy-id', topic: 'DBMS', score: 2, actions: [] }],
      });
      (prisma.improvementPlan.update as any).mockResolvedValueOnce(null);
      await expect(updateRoadmapProgress('u1', 'top-legacy-id', true)).resolves.toBeTruthy();

      (prisma.improvementPlan.findUnique as any).mockResolvedValueOnce({
        id: 'p1',
        userId: 'u1',
        plan: [{ id: 't1', topic: 'DBMS', score: 2, actions: [] }],
      });
      await expect(updateRoadmapProgress('u1', 'missing-action', true)).rejects.toThrow(
        NotFoundError
      );
    });
  });

  describe('github.service.ts', () => {
    it('handles empty login, unparseable repo, 404/410 skipped repos/PRs, /files fallback, and field fallbacks', async () => {
      await expect(analyzeUserContributions('   ', { token: 't' })).rejects.toThrow(
        GitHubUserNotFoundError
      );

      const fetchMock = vi.fn(async (url: string) => {
        if (url.includes('/search/issues')) {
          return new Response(
            JSON.stringify({
              items: [
                { number: 1 }, // missing pull_request.url -> skip
                { number: 2, pull_request: { url: 'https://api.github.com/bad-url' } }, // unparseable repo -> skip
                {
                  number: 3,
                  pull_request: { url: 'https://api.github.com/repos/org/gone-repo/pulls/3' },
                }, // repo 404 -> skip
                {
                  number: 4,
                  repository_url: 'https://api.github.com/repos/org/gone-pr',
                  pull_request: { url: 'https://api.github.com/repos/org/gone-pr/pulls/4' },
                },
                {
                  number: 5,
                  title: 'Item Title Fallback',
                  repository_url: 'https://api.github.com/repos/org/ok-repo',
                  pull_request: { url: 'https://api.github.com/repos/org/ok-repo/pulls/5' },
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/repos/org/gone-repo')) {
          return new Response('{}', { status: 404 });
        }
        if (url.endsWith('/repos/org/gone-pr')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.endsWith('/pulls/4')) {
          return new Response('{}', { status: 410 });
        }
        if (url.endsWith('/repos/org/ok-repo')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.endsWith('/pulls/5')) {
          return new Response(
            JSON.stringify({ merged_at: '2026-01-01T00:00:00Z' }),
            { status: 200 }
          );
        }
        if (url.includes('/pulls/5/files')) {
          return new Response(JSON.stringify([{ filename: 'a.ts' }, { filename: 'b.ts' }]), {
            status: 200,
          });
        }
        return new Response('{}', { status: 500 });
      });

      const list = await analyzeUserContributions('dev1', {
        token: 'ghp_test',
        fetchFn: fetchMock as any,
      });

      expect(list).toHaveLength(1);
      expect(list[0]).toEqual({
        repoName: 'org/ok-repo',
        repoUrl: 'https://github.com/org/ok-repo',
        repoStars: 0,
        title: 'Item Title Fallback',
        prNumber: 5,
        prUrl: 'https://github.com/org/ok-repo/pull/5',
        merged: true,
        additions: 0,
        deletions: 0,
        filesChanged: 2,
        changedFileNames: ['a.ts', 'b.ts'],
      });
    });

    it('throws on invalid handleGithubAnalyze payload and checks daily refresh + trigger edge cases', async () => {
      await expect(handleGithubAnalyze({ id: 'j1', payload: {} } as any)).rejects.toThrow(
        'Invalid github.analyze job payload'
      );

      expect(isEligibleForDailyGithubRefresh(null)).toBe(true);
      expect(isEligibleForDailyGithubRefresh('not-a-date')).toBe(true);
      expect(
        isEligibleForDailyGithubRefresh('2026-06-14T00:00:00Z', new Date('2026-06-15T00:00:00Z'))
      ).toBe(true);

      await expect(maybeEnqueueGithubAnalysis('u1', '   ')).resolves.toEqual({
        queued: false,
        reason: 'invalid_login',
      });

      (prisma.user.findUnique as any).mockResolvedValueOnce({ supabaseUserId: null });
      await expect(triggerGithubAnalysisIfLinked('u1')).resolves.toEqual({
        queued: false,
        reason: 'no_github_linked',
      });
    });
  });

  describe('session.service.ts, evaluator.service.ts, feedback.service.ts, errors.ts', () => {
    // addTurn runs inside prisma.$transaction and locks the session row with
    // SELECT ... FOR UPDATE ($queryRaw). The mocked client stands in for the transaction
    // client. vi.clearAllMocks() keeps implementations and queued once-values, so reset the
    // mocks these tests depend on to keep stubs from earlier tests from leaking in.
    beforeEach(() => {
      (prisma.session.findFirst as any).mockReset();
      (prisma.$queryRaw as any).mockReset();
      (prisma.$transaction as any).mockReset().mockImplementation(async (fn: any) => fn(prisma));
    });

    const lockSessionRow = (row: Record<string, unknown>) => {
      (prisma.$queryRaw as any).mockResolvedValue([row]);
    };

    it('validateEndReason normalizes empty string and rejects non-string input', () => {
      expect(validateEndReason('')).toBeNull();
      expect(() => validateEndReason(123)).toThrow(InvalidEndReasonError);
    });

    it('addTurn: rejects turn text exceeding 4000 characters (TS-4 P1)', async () => {
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'x'.repeat(4001))).rejects.toThrow(
        TurnTextTooLongError
      );
    });

    it('addTurn: rejects client-submitted AI turns in typed mode (TS-4 P3 / FX-15)', async () => {
      lockSessionRow({
        id: 's1',
        userId: 'u1',
        status: 'LIVE',
        mode: 'typed',
        startedAt: new Date(Date.now() - 5000),
      });
      await expect(
        addTurn('s1', 'u1', 'AI', 'Injected AI question', null, { fromClient: true })
      ).rejects.toThrow(TypedAiTurnError);
    });

    it('addTurn: rejects turns when session is already ENDED (TS-4 P2)', async () => {
      lockSessionRow({
        id: 's1',
        userId: 'u1',
        status: 'ENDED',
        mode: 'voice',
        startedAt: new Date(Date.now() - 5000),
      });
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'late turn')).rejects.toThrow(
        SessionEndedError
      );
    });

    it('addTurn: rethrows after 3 consecutive unique-index conflict attempts (TS-4 P9)', async () => {
      lockSessionRow({
        id: 's1',
        userId: 'u1',
        status: 'LIVE',
        mode: 'voice',
        startedAt: new Date(Date.now() - 5000),
      });
      (prisma.turn.findFirst as any).mockResolvedValue(null);
      (prisma.turn.count as any).mockResolvedValue(0);
      (prisma.turn.create as any).mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), {
          meta: { target: ['sessionId', 'turnIndex'] },
        })
      );

      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'Hello')).rejects.toThrow(
        'Unique constraint failed'
      );
      expect(prisma.turn.create).toHaveBeenCalledTimes(3);
    });

    it('addTurn: throws NotFoundError when the FOR UPDATE lock finds no owned session row (TS-4 P11)', async () => {
      (prisma.$queryRaw as any).mockResolvedValue([]);
      await expect(addTurn('s-other', 'u1', 'CANDIDATE', 'Hello')).rejects.toThrow(NotFoundError);
      expect(prisma.turn.create).not.toHaveBeenCalled();
    });

    it('addTurn: rejects turns past the session time limit with SessionExpiredError (TS-4 P12)', async () => {
      process.env.SESSION_MAX_DURATION_MINUTES = '15';
      process.env.SESSION_GRACE_PERIOD_MINUTES = '5';
      lockSessionRow({
        id: 's1',
        userId: 'u1',
        status: 'LIVE',
        mode: 'voice',
        startedAt: new Date(Date.now() - 21 * 60_000),
      });
      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'Late answer')).rejects.toThrow(
        SessionExpiredError
      );
      expect(prisma.turn.create).not.toHaveBeenCalled();
    });

    it('addTurn: computes elapsed time from an ISO-string startedAt in the locked row (TS-4 P13)', async () => {
      lockSessionRow({
        id: 's1',
        userId: 'u1',
        status: 'LIVE',
        mode: 'voice',
        startedAt: new Date(Date.now() - 30_000).toISOString(),
      });
      (prisma.turn.findFirst as any).mockResolvedValueOnce(null);
      (prisma.turn.count as any).mockResolvedValueOnce(0);
      (prisma.turn.create as any).mockImplementationOnce(async ({ data }: any) => data);

      const turn = await addTurn('s1', 'u1', 'CANDIDATE', 'Hello', 1200);
      expect(turn.timestampSec).toBeGreaterThanOrEqual(29);
      expect(turn.timestampSec).toBeLessThan(60);
      expect(turn).toMatchObject({ turnIndex: 1, latencyMs: 1200 });
    });

    it('addTurn: falls back to elapsedSec 0 when the locked row has no startedAt (TS-4 P14)', async () => {
      // assertSessionActive lets a row without startedAt through only under test
      // (NODE_ENV=test / VITEST); outside tests it fails closed as expired.
      lockSessionRow({ id: 's1', userId: 'u1', status: 'LIVE', mode: 'voice' });
      (prisma.turn.findFirst as any).mockResolvedValueOnce(null);
      (prisma.turn.count as any).mockResolvedValueOnce(2);
      (prisma.turn.create as any).mockImplementationOnce(async ({ data }: any) => data);

      await expect(addTurn('s1', 'u1', 'CANDIDATE', 'Hello')).resolves.toMatchObject({
        timestampSec: 0,
        turnIndex: 3,
        latencyMs: null,
      });
    });

    it('endSession: returns idempotently without $transaction when already ENDED (TS-4 P2)', async () => {
      (prisma.session.findFirst as any).mockResolvedValueOnce({
        id: 's1',
        userId: 'u1',
        status: 'ENDED',
      });
      await expect(endSession('s1', 'u1')).resolves.toMatchObject({ status: 'ENDED' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('endSession: returns the re-read row without a job when a concurrent request ended it first (TS-4 P4)', async () => {
      const live = { id: 's1', userId: 'u1', status: 'LIVE' };
      const endedElsewhere = { id: 's1', userId: 'u1', status: 'ENDED', endReason: 'other' };
      (prisma.session.findFirst as any)
        .mockResolvedValueOnce(live)
        .mockResolvedValueOnce(endedElsewhere);
      (prisma.session.updateMany as any).mockResolvedValueOnce({ count: 0 });

      await expect(endSession('s1', 'u1', 'finished_early')).resolves.toBe(endedElsewhere);
      expect(prisma.job.create).not.toHaveBeenCalled();
    });

    it('endSession: falls back to the pre-read session when the lost-race re-read finds no row (TS-4 P5)', async () => {
      const live = { id: 's1', userId: 'u1', status: 'LIVE' };
      (prisma.session.findFirst as any).mockResolvedValueOnce(live).mockResolvedValueOnce(null);
      (prisma.session.updateMany as any).mockResolvedValueOnce({ count: 0 });

      await expect(endSession('s1', 'u1')).resolves.toBe(live);
      expect(prisma.job.create).not.toHaveBeenCalled();
    });

    it('endSession: builds the ENDED session when the post-update re-read finds no row (TS-4 P6)', async () => {
      const live = { id: 's1', userId: 'u1', status: 'LIVE', endedAt: null, endReason: null };
      (prisma.session.findFirst as any)
        .mockResolvedValueOnce(live)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(live)
        .mockResolvedValueOnce(null);
      (prisma.session.updateMany as any)
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 });

      await expect(endSession('s1', 'u1', 'need_to_stop')).resolves.toMatchObject({
        id: 's1',
        status: 'ENDED',
        endedAt: expect.any(Date),
        endReason: 'need_to_stop',
      });
      await expect(endSession('s1', 'u1')).resolves.toMatchObject({
        status: 'ENDED',
        endReason: null,
      });
      expect(prisma.job.create).toHaveBeenCalledTimes(2);
      expect(prisma.job.create).toHaveBeenCalledWith({
        data: { type: 'session.ended', sessionId: 's1', status: 'pending' },
      });
    });

    it('evaluateTranscript: throws when requirePerAnswer is true and too many perAnswer entries exist (TS-4 P6)', async () => {
      const rubricCategories = getRubric('backend-developer').map((r) => ({
        category: r.category,
        score: 4,
        comment: 'Clear explanation with sound reasoning.',
        strengths: ['Clear structure'],
        improvements: ['Be briefer'],
        quote: 'My approach is X.',
      }));
      const makeEval = (perAnswer: any[]) => ({
        text: JSON.stringify({
          summary: 'Solid overview.',
          scores: rubricCategories,
          perAnswer,
        }),
      });

      await expect(
        evaluateTranscript(
          {
            roleId: 'backend-developer',
            turns: [
              { speaker: 'AI' as const, text: 'Explain ACID properties.' },
              { speaker: 'CANDIDATE' as const, text: 'Atomicity, Consistency, Isolation, Durability.' },
            ],
          },
          {
            requirePerAnswer: true,
            generate: async () =>
              makeEval([
                {
                  question: 'Explain ACID properties.',
                  summary: 'Good',
                  strengths: ['Accurate'],
                  improvements: ['Add examples'],
                },
                {
                  question: 'Extra?',
                  summary: 'Extra',
                  strengths: ['s'],
                  improvements: ['i'],
                },
              ]),
          }
        )
      ).rejects.toThrow('Too many per-answer feedback entries');
    });

    it('evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)', async () => {
      const rubricCategories = getRubric('backend-developer').map((r) => ({
        category: r.category,
        score: 4,
        comment: 'Clear explanation with sound reasoning.',
        strengths: ['Clear structure'],
        improvements: ['Be briefer'],
        quote: 'My approach is X.',
      }));
      const makeEval = (perAnswer: any[]) => ({
        text: JSON.stringify({
          summary: 'Solid overview.',
          scores: rubricCategories,
          perAnswer,
        }),
      });

      const filtered = await evaluateTranscript(
        {
          roleId: 'backend-developer',
          turns: [
            { speaker: 'CANDIDATE', text: 'Opening without AI question' },
            { speaker: 'AI', text: 'Q1?' },
            { speaker: 'CANDIDATE', text: 'A1' },
            { speaker: 'AI', text: 'Q2?' },
            { speaker: 'CANDIDATE', text: 'A2' },
            { speaker: 'AI', text: 'Q3?' },
            { speaker: 'CANDIDATE', text: 'A3' },
            { speaker: 'AI', text: 'Q4?' },
            { speaker: 'CANDIDATE', text: 'A4' },
          ],
        },
        {
          requirePerAnswer: false,
          generate: async () =>
            makeEval([
              { question: 'Q0', summary: 'no Q', strengths: ['s'], improvements: ['i'] }, // expected === null
              { question: '   ', summary: 'ok', strengths: ['s'], improvements: ['i'] }, // blank question
              { question: 'Q2?', summary: '   ', strengths: ['s'], improvements: ['i'] }, // blank summary
              { question: 'Q3?', summary: 'ok', strengths: ['   '], improvements: ['i'] }, // blank strength
              { question: 'Q4?', summary: 'ok', strengths: ['s'], improvements: ['   '] }, // blank improvement
              { question: 'Q5?', summary: 'extra', strengths: ['s'], improvements: ['i'] }, // expected === undefined
            ]),
        }
      );
      expect(filtered.perAnswer).toEqual([]);
    });

    it('covers feedback usage token merging, missing sessionId error, interviewer session ended, heuristic projects, and errors', async () => {
      const merged = mergeEvaluatorUsage(null, { promptTokenCount: undefined });
      expect(merged.totalTokens).toBe(0);

      const nq = mergeNextQuestionUsage(
        { promptTokens: 0, outputTokens: 0, totalTokens: 0, evaluator: { promptTokens: 1, outputTokens: 2, totalTokens: 3 } },
        {}
      );
      expect(nq.totalTokens).toBe(3);

      await expect(handleSessionEnded({ id: 'j-no-sess', sessionId: null } as any)).rejects.toThrow(
        'has no sessionId'
      );

      (prisma.session.findFirst as any).mockResolvedValueOnce({
        id: 's-ended',
        userId: 'u1',
        status: 'ENDED',
      });
      await expect(generateNextQuestion('s-ended', 'u1')).rejects.toThrow('already ended');

      // Cover callGemini inside generateNextQuestion (missing key, success + usageMetadata, AbortError timeout, non-timeout error)
      const liveSess = {
        id: 's-live-gemini',
        userId: 'u1',
        role: 'backend-developer',
        status: 'LIVE',
        mode: 'voice',
        startedAt: new Date(Date.now() - 5000),
        company: null,
        level: null,
        focus: null,
        jobContext: null,
        resumeId: null,
      };
      (prisma.session.findFirst as any).mockResolvedValue(liveSess);
      lockSessionRow(liveSess);
      (prisma.turn.findMany as any).mockResolvedValue([]);

      process.env.GEMINI_API_KEY = '';
      await expect(generateNextQuestion('s-live-gemini', 'u1')).rejects.toThrow(
        'GEMINI_API_KEY is not configured'
      );

      process.env.GEMINI_API_KEY = 'real-test-key';
      geminiGenerateContentMock.mockResolvedValueOnce({
        text: 'Interviewer: "Tell me about caching strategies?"',
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 0, totalTokenCount: 15 },
      });
      (prisma.turn.findFirst as any).mockResolvedValue(null);
      (prisma.turn.count as any).mockResolvedValue(0);
      (prisma.turn.create as any).mockResolvedValue({ id: 't-ai-1', text: 'Tell me about caching strategies?' });
      const created = await generateNextQuestion('s-live-gemini', 'u1');
      expect(created.text).toBe('Tell me about caching strategies?');

      // Production pins the primary and the fallback text model to Flash, so a failure is tried once.
      process.env.GEMINI_INTERVIEWER_MODEL = 'gemini-3.8-flash';
      process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';
      const callsBeforeFailures = geminiGenerateContentMock.mock.calls.length;
      geminiGenerateContentMock.mockRejectedValueOnce(
        Object.assign(new Error('timed out'), { name: 'TimeoutError' })
      );
      await expect(generateNextQuestion('s-live-gemini', 'u1')).rejects.toThrow(
        InterviewerTimeoutError
      );

      geminiGenerateContentMock.mockRejectedValueOnce(new Error('quota 429'));
      await expect(generateNextQuestion('s-live-gemini', 'u1')).rejects.toThrow('quota 429');
      expect(geminiGenerateContentMock.mock.calls.length).toBe(callsBeforeFailures + 2);
      expect(
        geminiGenerateContentMock.mock.calls.slice(callsBeforeFailures).map(([args]) => args.model)
      ).toEqual(['gemini-3.8-flash', 'gemini-3.8-flash']);
      delete process.env.GEMINI_INTERVIEWER_MODEL;
      delete process.env.GEMINI_FALLBACK_MODEL;

      const heuristic = extractResumeHeuristically(`Alex Morgan
alex@example.com
Projects
My First Project
Additional project details here
- Second bullet project
Summary
`);
      expect(heuristic.projects.length).toBeGreaterThan(0);

      const err = new AppError(418, 'Teapot');
      expect(err.status).toBe(418);
      await expect(getUserResourceOr404(Promise.resolve(null))).rejects.toThrow(NotFoundError);
    });
  });
});
