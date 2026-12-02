import { describe, it, expect, vi, beforeEach } from 'vitest';
import prisma from '../db';
import {
  generateNextQuestion,
  InterviewerTimeoutError,
} from '../services/interviewer.service';
import { SessionEndedError } from '../services/session.service';
import { NotFoundError } from '../errors';
import { recordNextQuestionUsage } from '../services/feedback.service';

vi.mock('../services/feedback.service', () => ({
  recordNextQuestionUsage: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../db', () => ({
  default: {
    session: { findFirst: vi.fn(), findMany: vi.fn() },
    resume: { findUnique: vi.fn() },
    turn: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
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
});
