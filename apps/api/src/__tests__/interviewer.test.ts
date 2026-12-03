import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import prisma from '../db';
import {
  generateNextQuestion,
  getInterviewerModel,
  InterviewerTimeoutError,
} from '../services/interviewer.service';
import { SessionEndedError } from '../services/session.service';
import { NotFoundError } from '../errors';
import { recordNextQuestionUsage } from '../services/feedback.service';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: any) {
    return {
      models: {
        generateContent: mockGenerateContent,
      },
    };
  }),
}));

vi.mock('../services/feedback.service', () => ({
  recordNextQuestionUsage: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../db', () => ({
  default: {
    user: { findUnique: vi.fn() },
    session: { findFirst: vi.fn(), findMany: vi.fn() },
    resume: { findUnique: vi.fn() },
    turn: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
    githubProfile: { findUnique: vi.fn() },
  },
}));

const USER_ID = 'user-1';
const LIVE_SESSION = {
  id: 'sess-abc',
  userId: USER_ID,
  role: 'software-engineer',
  status: 'LIVE',
  startedAt: new Date(Date.now() - 5000),
  endedAt: null,
  createdAt: new Date(Date.now() - 5000),
  resumeId: 'resume-1',
};

describe('interviewer.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (prisma.session.findFirst as any).mockResolvedValue(LIVE_SESSION);
    (prisma.session.findMany as any).mockResolvedValue([]);
    (prisma.turn.findMany as any).mockResolvedValue([]);
    (prisma.turn.findFirst as any).mockResolvedValue(null);
    (prisma.turn.count as any).mockResolvedValue(0);
    (prisma.githubProfile.findUnique as any).mockReset().mockResolvedValue(null);
    (prisma.user.findUnique as any).mockReset().mockResolvedValue(null);
    (prisma.resume.findUnique as any).mockResolvedValue({
      id: 'resume-1',
      parsedProfile: JSON.stringify({
        name: 'Candidate',
        skills: ['React', 'TypeScript', 'Node.js'],
        projects: [],
        experience: ['Frontend Developer at Tech Corp'],
        education: [],
      }),
    });
    (prisma.turn.create as any).mockImplementation(({ data }: any) =>
      Promise.resolve({
        id: 'turn-new',
        ...data,
        createdAt: new Date().toISOString(),
      })
    );
  });

  it('generates a question using injected generator, cleans prefixes/quotes, and saves it as AI turn', async () => {
    let capturedPrompt = '';
    const mockGenerate = vi.fn().mockImplementation((prompt: string) => {
      capturedPrompt = prompt;
      return Promise.resolve('Interviewer: "Can you explain how React handles reconcilation under the hood?"');
    });

    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
    });

    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(capturedPrompt).toContain('ROLE & PERSONA:');
    expect(capturedPrompt).toContain('Software Engineer');
    expect(capturedPrompt).toContain('Tech Corp'); // from resume
    expect(result.speaker).toBe('AI');
    expect(result.text).toBe('Can you explain how React handles reconcilation under the hood?');
    expect(result.turnIndex).toBe(1);
  });

  it('throws NotFoundError if session is not owned by user', async () => {
    (prisma.session.findFirst as any).mockResolvedValue(null);

    await expect(
      generateNextQuestion('other-session', USER_ID, { generate: vi.fn() })
    ).rejects.toThrow(NotFoundError);
  });

  it('throws SessionEndedError if session is not LIVE', async () => {
    (prisma.session.findFirst as any).mockResolvedValue({
      ...LIVE_SESSION,
      status: 'ENDED',
      endedAt: new Date(),
    });

    await expect(
      generateNextQuestion(LIVE_SESSION.id, USER_ID, { generate: vi.fn() })
    ).rejects.toThrow(SessionEndedError);
  });

  it('throws an error if generated question text is empty or whitespace', async () => {
    const mockGenerate = vi.fn().mockResolvedValue('   ');

    await expect(
      generateNextQuestion(LIVE_SESSION.id, USER_ID, { generate: mockGenerate })
    ).rejects.toThrow('Generated question was empty');
  });

  it('handles LLM timeout properly', async () => {
    const mockGenerate = vi.fn().mockRejectedValue(new InterviewerTimeoutError());

    await expect(
      generateNextQuestion(LIVE_SESSION.id, USER_ID, { generate: mockGenerate })
    ).rejects.toThrow(InterviewerTimeoutError);
  });

  it('records token usage when generator returns GenerateQuestionResult with usageMetadata (S-8)', async () => {
    const mockGenerate = vi.fn().mockResolvedValue({
      text: 'Can you describe your experience with microservices?',
      usageMetadata: { promptTokenCount: 420, candidatesTokenCount: 85, totalTokenCount: 505 },
    });

    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
    });

    expect(result.speaker).toBe('AI');
    expect(result.text).toBe('Can you describe your experience with microservices?');
    expect(recordNextQuestionUsage).toHaveBeenCalledWith(LIVE_SESSION.id, {
      promptTokenCount: 420,
      candidatesTokenCount: 85,
      totalTokenCount: 505,
    });
  });

  it('does not attempt to record usage when generator returns plain string without usageMetadata', async () => {
    const mockGenerate = vi.fn().mockResolvedValue('What is your favorite design pattern?');

    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
    });

    expect(result.text).toBe('What is your favorite design pattern?');
    expect(recordNextQuestionUsage).not.toHaveBeenCalled();
  });

  it('best-effort tracking: continues and saves turn even if recordNextQuestionUsage fails (S-8 review)', async () => {
    vi.mocked(recordNextQuestionUsage).mockRejectedValueOnce(new Error('DB connection dropped'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const mockGenerate = vi.fn().mockResolvedValue({
      text: 'Tell me about a time you resolved a merge conflict.',
      usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 50, totalTokenCount: 350 },
    });

    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
    });

    expect(result.speaker).toBe('AI');
    expect(result.text).toBe('Tell me about a time you resolved a merge conflict.');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to record next-question token usage')
    );
    warnSpy.mockRestore();
  });

  it('returns the existing AI turn without calling Gemini when the last turn is already AI (FX-15)', async () => {
    const existingAiTurn = {
      id: 'turn-existing-ai',
      sessionId: LIVE_SESSION.id,
      speaker: 'AI' as const,
      text: 'How do you handle database migrations safely?',
      timestampSec: 12,
      turnIndex: 3,
      createdAt: new Date().toISOString(),
    };
    (prisma.turn.findMany as any).mockResolvedValueOnce([
      {
        id: 'turn-1',
        sessionId: LIVE_SESSION.id,
        speaker: 'AI',
        text: 'Opening question?',
        timestampSec: 0,
        turnIndex: 1,
      },
      {
        id: 'turn-2',
        sessionId: LIVE_SESSION.id,
        speaker: 'CANDIDATE',
        text: 'My opening answer.',
        timestampSec: 6,
        turnIndex: 2,
      },
      existingAiTurn,
    ]);

    const mockGenerate = vi.fn();
    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
    });

    expect(result).toEqual(existingAiTurn);
    expect(mockGenerate).not.toHaveBeenCalled();
    expect(prisma.turn.create).not.toHaveBeenCalled();
    expect(recordNextQuestionUsage).not.toHaveBeenCalled();
  });

  it('generates a new AI turn when the last turn is CANDIDATE (FX-15)', async () => {
    (prisma.turn.findMany as any).mockResolvedValueOnce([
      {
        id: 'turn-1',
        sessionId: LIVE_SESSION.id,
        speaker: 'AI',
        text: 'Opening question?',
        timestampSec: 0,
        turnIndex: 1,
      },
      {
        id: 'turn-2',
        sessionId: LIVE_SESSION.id,
        speaker: 'CANDIDATE',
        text: 'We use expand-contract migrations.',
        timestampSec: 8,
        turnIndex: 2,
      },
    ]);

    const mockGenerate = vi.fn().mockResolvedValue('How do you verify a backfill finished before dropping old columns?');
    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
    });

    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(result.speaker).toBe('AI');
    expect(result.text).toBe('How do you verify a backfill finished before dropping old columns?');
  });

  it('includes verified GitHub highlights in the typed interviewer prompt and instructs asking about them', async () => {
    (prisma.githubProfile.findUnique as any).mockResolvedValueOnce({
      login: 'typed-dev',
      contributions: [
        {
          repoName: 'org/typed-repo',
          repoUrl: 'https://github.com/org/typed-repo',
          repoStars: 310,
          title: 'Add Redis distributed lock',
          prNumber: 22,
          prUrl: 'https://github.com/org/typed-repo/pull/22',
          merged: true,
          additions: 80,
          deletions: 15,
          filesChanged: 2,
          isMeaningful: true,
          summary: 'Added Redis-backed distributed lock with lease renewal.',
        },
      ],
    });

    let capturedPrompt = '';
    const mockGenerate = vi.fn().mockImplementation((prompt: string) => {
      capturedPrompt = prompt;
      return Promise.resolve('Can you walk me through the Redis lock lease renewal design in org/typed-repo?');
    });

    const result = await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: mockGenerate,
      verifiedGitHubLogin: 'typed-dev',
      remainingSeconds: 600,
    });

    expect(result.text).toContain('Redis lock lease renewal');
    expect(capturedPrompt).toContain('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS');
    expect(capturedPrompt).toContain('Added Redis-backed distributed lock with lease renewal.');
    expect(capturedPrompt).toContain('Ask the candidate about at least one of these genuine open-source contributions');
    expect(capturedPrompt).toContain('ask your opening warm-up question');
  });

  it('omits GitHub context and never forces GitHub questions when user is unlinked or has no meaningful highlights', async () => {
    (prisma.githubProfile.findUnique as any).mockResolvedValue({
      login: 'stale-dev',
      contributions: [
        {
          repoName: 'org/stale',
          repoUrl: 'https://github.com/org/stale',
          repoStars: 100,
          title: 'Old work',
          prNumber: 3,
          prUrl: 'https://github.com/org/stale/pull/3',
          merged: true,
          additions: 50,
          deletions: 10,
          filesChanged: 1,
          isMeaningful: true,
          summary: 'Should not appear when unlinked.',
        },
      ],
    });

    let capturedUnlinkedPrompt = '';
    await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: (prompt: string) => {
        capturedUnlinkedPrompt = prompt;
        return Promise.resolve('Tell me about your recent TypeScript project.');
      },
      verifiedGitHubLogin: null,
    });

    expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
    expect(capturedUnlinkedPrompt).not.toContain('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS');
    expect(capturedUnlinkedPrompt).not.toContain('Should not appear when unlinked.');
  });

  it('preserves turn history and remainingSeconds wrap-up behavior alongside GitHub highlights', async () => {
    (prisma.turn.findMany as any).mockResolvedValueOnce([
      { speaker: 'AI', text: 'What did you build in org/typed-repo?' },
      { speaker: 'CANDIDATE', text: 'I built a distributed lock using Redis Lua scripts.' },
    ]);
    (prisma.githubProfile.findUnique as any).mockResolvedValueOnce({
      login: 'typed-dev',
      contributions: [
        {
          repoName: 'org/typed-repo',
          repoUrl: 'https://github.com/org/typed-repo',
          repoStars: 310,
          title: 'Add Redis distributed lock',
          prNumber: 22,
          prUrl: 'https://github.com/org/typed-repo/pull/22',
          merged: true,
          additions: 80,
          deletions: 15,
          filesChanged: 2,
          isMeaningful: true,
          summary: 'Added Redis-backed distributed lock with lease renewal.',
        },
      ],
    });

    let capturedPrompt = '';
    await generateNextQuestion(LIVE_SESSION.id, USER_ID, {
      generate: (prompt: string) => {
        capturedPrompt = prompt;
        return Promise.resolve('Any final questions before we wrap up?');
      },
      verifiedGitHubLogin: 'typed-dev',
      remainingSeconds: 90,
    });

    expect(capturedPrompt).toContain('Added Redis-backed distributed lock with lease renewal.');
    expect(capturedPrompt).toContain('Candidate: I built a distributed lock using Redis Lua scripts.');
    expect(capturedPrompt).toContain('2 MINUTES OR LESS REMAIN IN THE INTERVIEW');
  });
  describe('model selection (FX-17)', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    it('prefers GEMINI_INTERVIEWER_MODEL over GEMINI_EVAL_MODEL and default', () => {
      expect(
        getInterviewerModel({
          GEMINI_INTERVIEWER_MODEL: 'gemini-3.8-pro',
          GEMINI_EVAL_MODEL: 'gemini-3.8-flash',
        })
      ).toBe('gemini-3.8-pro');
    });

    it('falls back to GEMINI_EVAL_MODEL when GEMINI_INTERVIEWER_MODEL is unset or blank', () => {
      expect(
        getInterviewerModel({
          GEMINI_INTERVIEWER_MODEL: '   ',
          GEMINI_EVAL_MODEL: 'gemini-3.5-flash',
        })
      ).toBe('gemini-3.5-flash');
      expect(getInterviewerModel({ GEMINI_EVAL_MODEL: 'gemini-3.5-flash' })).toBe('gemini-3.5-flash');
    });

    it('falls back to gemini-4-hydrogen when neither env var is set', () => {
      expect(getInterviewerModel({})).toBe('gemini-4-hydrogen');
    });

    it('passes GEMINI_INTERVIEWER_MODEL to GoogleGenAI.models.generateContent when calling Gemini', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      process.env.GEMINI_INTERVIEWER_MODEL = 'gemini-custom-interviewer';
      process.env.GEMINI_EVAL_MODEL = 'gemini-eval-other';

      mockGenerateContent.mockResolvedValueOnce({
        text: 'How do you index a composite key in Postgres?',
      });

      const turn = await generateNextQuestion(LIVE_SESSION.id, USER_ID);

      expect(mockGenerateContent).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gemini-custom-interviewer',
        })
      );
      expect(turn.text).toBe('How do you index a composite key in Postgres?');
    });

    it('passes GEMINI_EVAL_MODEL fallback to GoogleGenAI.models.generateContent when GEMINI_INTERVIEWER_MODEL is unset', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      delete process.env.GEMINI_INTERVIEWER_MODEL;
      process.env.GEMINI_EVAL_MODEL = 'gemini-eval-fallback';

      mockGenerateContent.mockResolvedValueOnce({
        text: 'What causes lock contention in Postgres?',
      });

      await generateNextQuestion(LIVE_SESSION.id, USER_ID);

      expect(mockGenerateContent).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gemini-eval-fallback',
        })
      );
    });
  });
});
