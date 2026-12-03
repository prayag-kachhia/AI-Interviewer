import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Job } from '../generated/prisma/client';

// Records what the insights service passes to the Gemini SDK, without reaching the real API.
const sdk = vi.hoisted(() => ({
  options: [] as unknown[],
  generateContent: vi.fn(),
}));

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  class GoogleGenAI {
    models = { generateContent: sdk.generateContent };
    constructor(options: unknown) {
      sdk.options.push(options);
    }
  }
  return { ...actual, GoogleGenAI };
});

vi.mock('../db', () => ({
  default: {
    session: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    improvementPlan: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

import prisma from '../db';
import { NotFoundError } from '../errors';
import { getResourcesByTopic } from '../data/resources';
import {
  buildInsightsPrompt,
  enrichPlanRecord,
  handleInsightsRefresh,
  refreshInsightsForUser,
  updateRoadmapProgress,
} from '../services/insights.service';

const USER_ID = 'user-cov-1';

const READY_SESSION = {
  role: 'backend-developer',
  feedback: { status: 'ready', summary: 'Solid on indexes.', scores: [] },
  turns: [{ speaker: 'CANDIDATE', text: 'A B-tree index speeds up range reads.' }],
};

const VALID_INSIGHTS = JSON.stringify({ topics: [{ topic: 'DBMS', score: 2, summary: 'Needs work.' }] });

function mockUpsertEcho() {
  vi.mocked(prisma.improvementPlan.upsert).mockImplementation((async (args: any) => ({
    id: 'plan-1',
    userId: USER_ID,
    topics: args.create.topics,
    plan: args.create.plan,
  })) as any);
}

describe('insights.service: remaining paths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdk.options.length = 0;
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('GEMINI_INSIGHTS_MODEL', '');
    vi.stubEnv('GEMINI_EVAL_MODEL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('buildInsightsPrompt', () => {
    it('omits the feedback block for a session without feedback and the answers block when the candidate said nothing', () => {
      const prompt = buildInsightsPrompt([
        {
          role: 'frontend-developer',
          feedback: null,
          turns: [{ speaker: 'CANDIDATE', text: 'I would memoise the selector.' }],
        },
        {
          role: 'qa-engineer',
          feedback: { summary: 'Quiet session.', scores: [] },
          turns: [
            { speaker: 'INTERVIEWER', text: 'Tell me about flaky tests.' },
            { speaker: 'CANDIDATE', text: '   ' },
          ],
        },
      ]);

      expect(prompt).toContain('--- Session 1 (frontend-developer) ---');
      expect(prompt).toContain('- Candidate: "I would memoise the selector."');
      expect(prompt).toContain('--- Session 2 (qa-engineer) ---');
      expect(prompt).toContain('Feedback Summary: Quiet session.');
      // Only the first session contributes candidate answers; the blank answer is dropped.
      expect(prompt.match(/Candidate Transcript Answers:/g)).toHaveLength(1);
      expect(prompt).not.toContain('Tell me about flaky tests.');
      // The session without feedback has no feedback summary line of its own.
      expect(prompt.match(/Feedback Summary:/g)).toHaveLength(1);
    });
  });

  describe('refreshInsightsForUser', () => {
    it('keeps sessions with real candidate answers even when feedback is not ready, and carries completed actions over', async () => {
      vi.mocked(prisma.session.findMany).mockResolvedValue([
        {
          role: 'qa-engineer',
          feedback: { status: 'pending' },
          turns: [
            { speaker: 'INTERVIEWER', text: 'Explain joins.' },
            { speaker: 'CANDIDATE', text: '  ' },
          ],
        },
        {
          role: 'data-engineer',
          feedback: null,
          turns: [{ speaker: 'CANDIDATE', text: 'An index speeds up reads.' }],
        },
      ] as any);
      vi.mocked(prisma.improvementPlan.findUnique).mockResolvedValue({
        plan: [
          {
            topic: 'DBMS',
            actions: [
              { completed: true, resourceId: 'dbms-acid-transactions' },
              { completed: false, id: 'dbms-dbms-concurrency-mvcc' },
            ],
          },
          { topic: 'SQL', actions: [{ completed: true, id: 'sql-sql-queries-joins' }] },
          { topic: 'OS', completed: true, id: 'os-os-three-easy-pieces' },
          { topic: 'CN', completed: true, resourceId: 'cn-http-overview' },
          { topic: 'DSA', completed: false },
        ],
      } as any);
      mockUpsertEcho();

      const generate = vi.fn().mockResolvedValue({
        text: JSON.stringify({
          topics: [
            { topic: 'SQL', score: 1 },
            { topic: 'DBMS', score: 2 },
            { topic: 'CN', score: 2 },
            { topic: 'OS', score: 3 },
            { topic: 'DSA', score: 5 },
          ],
        }),
      });

      await refreshInsightsForUser(USER_ID, { generate });

      const prompt = generate.mock.calls[0][0] as string;
      expect(prompt).toContain('--- Session 1 (data-engineer) ---');
      expect(prompt).toContain('An index speeds up reads.');
      expect(prompt).not.toContain('qa-engineer');

      const upsertArgs = vi.mocked(prisma.improvementPlan.upsert).mock.calls[0][0] as any;
      const plan = upsertArgs.create.plan as Array<{ topic: string; actions: Array<{ id: string; completed: boolean }> }>;
      expect(plan.map((tp) => tp.topic)).toEqual(['SQL', 'CN', 'DBMS', 'OS']);
      const completed = plan
        .flatMap((tp) => tp.actions)
        .filter((a) => a.completed)
        .map((a) => a.id)
        .sort();
      expect(completed).toEqual([
        'cn-cn-http-overview',
        'dbms-dbms-acid-transactions',
        'os-os-three-easy-pieces',
        'sql-sql-queries-joins',
      ]);
    });

    it('rejects when the generator does not answer within the timeout', async () => {
      vi.mocked(prisma.session.findMany).mockResolvedValue([READY_SESSION] as any);
      const never = () => new Promise<string>(() => {});

      await expect(refreshInsightsForUser(USER_ID, { generate: never, timeoutMs: 10 })).rejects.toThrow(
        'Insights generation timed out after 10 ms'
      );
      expect(prisma.improvementPlan.upsert).not.toHaveBeenCalled();
    });

    describe('default Gemini generator', () => {
      beforeEach(() => {
        vi.mocked(prisma.session.findMany).mockResolvedValue([READY_SESSION] as any);
        vi.mocked(prisma.improvementPlan.findUnique).mockResolvedValue(null);
        mockUpsertEcho();
      });

      it('refuses to call Gemini without an API key', async () => {
        await expect(refreshInsightsForUser(USER_ID)).rejects.toThrow('GEMINI_API_KEY is not configured');
        expect(sdk.generateContent).not.toHaveBeenCalled();
      });

      it('uses GEMINI_INSIGHTS_MODEL first and stores the parsed topics', async () => {
        vi.stubEnv('GEMINI_API_KEY', ' test-key ');
        vi.stubEnv('GEMINI_INSIGHTS_MODEL', 'insights-model');
        vi.stubEnv('GEMINI_EVAL_MODEL', 'eval-model');
        sdk.generateContent.mockResolvedValue({ text: VALID_INSIGHTS });

        const result = await refreshInsightsForUser(USER_ID, { timeoutMs: 1234 });

        expect(sdk.options).toEqual([{ apiKey: 'test-key', httpOptions: { timeout: 1234 } }]);
        const request = sdk.generateContent.mock.calls[0][0];
        expect(request.model).toBe('insights-model');
        expect(request.contents).toContain('A B-tree index speeds up range reads.');
        expect(request.config).toMatchObject({ responseMimeType: 'application/json', temperature: 0.2 });
        expect(request.config.abortSignal).toBeInstanceOf(AbortSignal);
        expect(result.topics).toEqual([{ topic: 'DBMS', score: 2, summary: 'Needs work.' }]);
      });

      it('falls back to GEMINI_EVAL_MODEL when no insights model is set', async () => {
        vi.stubEnv('GEMINI_API_KEY', 'test-key');
        vi.stubEnv('GEMINI_EVAL_MODEL', 'eval-model');
        sdk.generateContent.mockResolvedValue({ text: VALID_INSIGHTS });

        await refreshInsightsForUser(USER_ID);

        expect(sdk.generateContent.mock.calls[0][0].model).toBe('eval-model');
      });

      it('falls back to the default model and treats a missing response text as invalid JSON', async () => {
        vi.stubEnv('GEMINI_API_KEY', 'test-key');
        sdk.generateContent.mockResolvedValue({});

        await expect(refreshInsightsForUser(USER_ID)).rejects.toThrow(
          'The insights generator did not return valid JSON'
        );
        expect(sdk.generateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
        expect(prisma.improvementPlan.upsert).not.toHaveBeenCalled();
      });
    });
  });

  describe('handleInsightsRefresh', () => {
    it('fails clearly when the job has neither a payload nor a session', async () => {
      const job = { id: 'job-77', type: 'insights.refresh', payload: null, sessionId: null } as unknown as Job;

      await expect(handleInsightsRefresh(job)).rejects.toThrow(
        'Job job-77 has no userId and cannot resolve session'
      );
      expect(prisma.session.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('enrichPlanRecord', () => {
    it('treats non-array plan and topics as empty and keeps string dates', () => {
      const enriched = enrichPlanRecord({
        id: 'plan-9',
        userId: USER_ID,
        topics: null,
        plan: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      });

      expect(enriched).toEqual({
        id: 'plan-9',
        userId: USER_ID,
        topics: [],
        plan: [],
        resources: [],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      });
    });

    it('gives a topic without actions an empty action list but still lists its resources', () => {
      const enriched = enrichPlanRecord({
        id: 'plan-10',
        userId: USER_ID,
        topics: [],
        plan: [{ topic: 'DBMS', score: 2 }],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      });

      expect(enriched.plan).toEqual([{ topic: 'DBMS', score: 2, actions: [] }]);
      expect(enriched.resources.map((r) => r.id)).toEqual(getResourcesByTopic('DBMS').map((r) => r.id));
    });
  });

  describe('updateRoadmapProgress', () => {
    it('reports a missing action when the stored plan is not a list', async () => {
      vi.mocked(prisma.improvementPlan.findUnique).mockResolvedValue({
        id: 'plan-11',
        userId: USER_ID,
        topics: [],
        plan: { unexpected: true },
      } as any);

      const attempt = updateRoadmapProgress(USER_ID, 'dbms-dbms-acid-transactions');

      await expect(attempt).rejects.toBeInstanceOf(NotFoundError);
      await expect(attempt).rejects.toThrow("Roadmap action 'dbms-dbms-acid-transactions' not found");
      expect(prisma.improvementPlan.update).not.toHaveBeenCalled();
    });

    it('finds a legacy topic-level item that has no actions list', async () => {
      const legacyItem = { id: 'plan-dbms', topic: 'DBMS', score: 2, resourceId: 'dbms-acid-transactions' };
      vi.mocked(prisma.improvementPlan.findUnique).mockResolvedValue({
        id: 'plan-12',
        userId: USER_ID,
        topics: [],
        plan: [legacyItem],
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      } as any);
      vi.mocked(prisma.improvementPlan.update).mockImplementation((async (args: any) => ({
        id: 'plan-12',
        userId: USER_ID,
        topics: [],
        plan: args.data.plan,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        updatedAt: new Date('2026-12-03T00:00:00.000Z'),
      })) as any);

      const result = await updateRoadmapProgress(USER_ID, 'plan-dbms', true);

      expect(prisma.improvementPlan.update).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        data: { plan: [{ ...legacyItem, actions: [] }] },
      });
      expect(result.plan).toEqual([{ ...legacyItem, actions: [] }]);
      expect(result.updatedAt).toBe('2026-12-03T00:00:00.000Z');
    });
  });
});
