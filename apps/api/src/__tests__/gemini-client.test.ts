import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockGenerateContent, mockGoogleGenAIConstructor } = vi.hoisted(() => {
  const mockGenerateContent = vi.fn();
  const mockGoogleGenAIConstructor = vi.fn().mockImplementation(function (this: any) {
    return {
      models: {
        generateContent: mockGenerateContent,
      },
    };
  });
  return { mockGenerateContent, mockGoogleGenAIConstructor };
});

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  return {
    ...actual,
    GoogleGenAI: mockGoogleGenAIConstructor,
  };
});

vi.mock('../db', () => ({
  default: {
    user: { findUnique: vi.fn() },
    session: { findFirst: vi.fn(), findMany: vi.fn() },
    resume: { findUnique: vi.fn() },
    turn: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
    githubProfile: { findUnique: vi.fn() },
    improvementPlan: { upsert: vi.fn(), findUnique: vi.fn() },
  },
}));

vi.mock('../services/feedback.service', () => ({
  recordNextQuestionUsage: vi.fn().mockResolvedValue(undefined),
}));

import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_TEXT_MODEL,
  MIN_FALLBACK_TIMEOUT_MS,
  PRIMARY_TIMEOUT_BUDGET_RATIO,
  generateTextWithFallback,
  getGeminiFallbackModel,
  isPlaceholderGeminiApiKey,
} from '../services/gemini-client';
import { EVALUATION_TIMEOUT_MS, evaluateTranscript } from '../services/evaluator.service';
import { RESUME_ANALYSIS_TIMEOUT_MS, analyzeResumeWithAI } from '../services/gemini.service';
import { NEXT_QUESTION_TIMEOUT_MS, generateNextQuestion } from '../services/interviewer.service';
import { INSIGHTS_TIMEOUT_MS, refreshInsightsForUser } from '../services/insights.service';
import { DEFAULT_RESUME_MATCH_TIMEOUT_MS, matchResumeWithJobDescription } from '../services/resume-match.service';
import { GITHUB_SUMMARY_TIMEOUT_MS, summarizeMeaningfulContributions } from '../services/github.service';
import prisma from '../db';

describe('gemini-client (FX-20: Gemini 4 Hydrogen + Flash fallback)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GEMINI_API_KEY: 'AIzaSyRealTestKey1234567890' };
    delete process.env.GEMINI_FALLBACK_MODEL;
    delete process.env.GEMINI_EVAL_MODEL;
    delete process.env.GEMINI_RESUME_MODEL;
    delete process.env.GEMINI_INTERVIEWER_MODEL;
    delete process.env.GEMINI_INSIGHTS_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it('uses gemini-4-hydrogen first and returns usageMetadata and modelUsed on success', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    mockGenerateContent.mockResolvedValueOnce({
      text: '{"ok":true}',
      usageMetadata: {
        promptTokenCount: 120,
        candidatesTokenCount: 45,
        thoughtsTokenCount: 15,
        totalTokenCount: 180,
      },
    });

    const result = await generateTextWithFallback({
      service: 'evaluator',
      contents: 'SECRET_PROMPT_TEXT',
      config: { temperature: 0.2, responseMimeType: 'application/json' },
      timeoutMs: 30_000,
    });

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: DEFAULT_GEMINI_TEXT_MODEL,
        contents: 'SECRET_PROMPT_TEXT',
        config: expect.objectContaining({
          temperature: 0.2,
          responseMimeType: 'application/json',
          httpOptions: expect.objectContaining({
            retryOptions: { attempts: 1 },
          }),
          abortSignal: expect.any(AbortSignal),
        }),
      })
    );
    expect(result).toEqual({
      text: '{"ok":true}',
      modelUsed: 'gemini-4-hydrogen',
      usedFallback: false,
      usageMetadata: {
        promptTokenCount: 120,
        candidatesTokenCount: 45,
        thoughtsTokenCount: 15,
        totalTokenCount: 180,
      },
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining('gemini-4-hydrogen')
    );
    // Ensure logs never expose prompt text or API key
    for (const call of infoSpy.mock.calls) {
      const msg = call.join(' ');
      expect(msg).not.toContain('SECRET_PROMPT_TEXT');
      expect(msg).not.toContain('AIzaSyRealTestKey1234567890');
    }
  });

  it('falls back once to gemini-3.8-flash when gemini-4-hydrogen fails, preserving config and usageMetadata', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    mockGenerateContent
      .mockRejectedValueOnce(new Error('503 Service Unavailable'))
      .mockResolvedValueOnce({
        text: '{"fallback":true}',
        usageMetadata: {
          promptTokenCount: 200,
          candidatesTokenCount: 80,
          totalTokenCount: 280,
        },
      });

    const result = await generateTextWithFallback({
      service: 'evaluator',
      contents: 'prompt body',
      config: { temperature: 0.2, responseMimeType: 'application/json' },
      timeoutMs: 30_000,
    });

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
    expect(mockGenerateContent.mock.calls[1][0].model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(mockGenerateContent.mock.calls[1][0].config).toEqual(
      expect.objectContaining({
        temperature: 0.2,
        responseMimeType: 'application/json',
        httpOptions: expect.objectContaining({
          retryOptions: { attempts: 1 },
        }),
      })
    );
    expect(result.text).toBe('{"fallback":true}');
    expect(result.modelUsed).toBe('gemini-3.8-flash');
    expect(result.usedFallback).toBe(true);
    expect(result.usageMetadata).toEqual({
      promptTokenCount: 200,
      candidatesTokenCount: 80,
      thoughtsTokenCount: undefined,
      totalTokenCount: 280,
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('gemini-3.8-flash'));
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('gemini-3.8-flash'));
  });

  it('uses GEMINI_FALLBACK_MODEL when configured', async () => {
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash';
    expect(getGeminiFallbackModel()).toBe('gemini-3.5-flash');

    mockGenerateContent
      .mockRejectedValueOnce(new Error('500 internal error'))
      .mockResolvedValueOnce({ text: 'ok' });

    const result = await generateTextWithFallback({
      service: 'interviewer',
      contents: 'hi',
      timeoutMs: 15_000,
    });

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.5-flash');
    expect(result.modelUsed).toBe('gemini-3.5-flash');
    expect(result.usedFallback).toBe(true);
  });

  it('throws when both primary and fallback models fail and never retries Flash', async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error('Hydrogen unavailable'))
      .mockRejectedValueOnce(new Error('Flash unavailable'));

    await expect(
      generateTextWithFallback({
        service: 'evaluator',
        contents: 'hi',
        timeoutMs: 15_000,
      })
    ).rejects.toThrow('Flash unavailable');

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it('does not fall back when primary model equals fallback model', async () => {
    mockGenerateContent.mockRejectedValueOnce(new Error('Same model failed'));

    await expect(
      generateTextWithFallback({
        service: 'evaluator',
        model: 'gemini-3.8-flash',
        fallbackModel: 'gemini-3.8-flash',
        contents: 'hi',
        timeoutMs: 15_000,
      })
    ).rejects.toThrow('Same model failed');

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('falls back once to Flash when Hydrogen times out, within the single overall deadline', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    mockGenerateContent.mockImplementation(async (req: any) => {
      if (req.model === 'gemini-4-hydrogen') {
        await new Promise((resolve) => setTimeout(resolve, 35));
        const timeoutErr = new Error('Hydrogen request timed out');
        timeoutErr.name = 'TimeoutError';
        throw timeoutErr;
      }
      return {
        text: '{"recovered":true}',
        usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20, totalTokenCount: 70 },
      };
    });

    const result = await generateTextWithFallback({
      service: 'evaluator',
      contents: 'prompt',
      timeoutMs: 30_000,
    });

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    const primaryTimeout = mockGenerateContent.mock.calls[0][0].config.httpOptions.timeout;
    const fallbackTimeout = mockGenerateContent.mock.calls[1][0].config.httpOptions.timeout;
    expect(primaryTimeout).toBe(15_000);
    expect(fallbackTimeout).toBeGreaterThanOrEqual(MIN_FALLBACK_TIMEOUT_MS);
    expect(fallbackTimeout).toBeLessThanOrEqual(30_000 - 30);
    expect(result.modelUsed).toBe('gemini-3.8-flash');
    expect(result.usedFallback).toBe(true);
    expect(result.text).toBe('{"recovered":true}');
    // Ensure safe error logging does not leak raw error message
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('TimeoutError'));
    expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('Hydrogen request timed out'));
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('gemini-3.8-flash'));
  });

  it('propagates primary error without calling Flash when both attempts would exhaust the overall budget', async () => {
    mockGenerateContent.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      const timeoutErr = new Error('Exhausted budget');
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    });

    await expect(
      generateTextWithFallback({
        service: 'interviewer',
        contents: 'hi',
        timeoutMs: 50,
      })
    ).rejects.toThrow('Exhausted budget');

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('propagates Flash error when Hydrogen times out and Flash also exhausts remaining budget', async () => {
    mockGenerateContent
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
        const err = new Error('Hydrogen timed out');
        err.name = 'TimeoutError';
        throw err;
      })
      .mockImplementationOnce(async () => {
        const err = new Error('Flash timed out');
        err.name = 'TimeoutError';
        throw err;
      });

    await expect(
      generateTextWithFallback({
        service: 'evaluator',
        contents: 'hi',
        timeoutMs: 30_000,
      })
    ).rejects.toThrow('Flash timed out');

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(mockGenerateContent.mock.calls[1][0].config.httpOptions.timeout).toBeLessThanOrEqual(30_000 - 25);
  });

  it('does not expose raw provider error messages in fallback logs', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sensitiveErr: any = new Error('SENSITIVE_PROVIDER_PAYLOAD_AND_REQUEST_URL');
    sensitiveErr.name = 'ApiError';
    sensitiveErr.status = 503;

    mockGenerateContent
      .mockRejectedValueOnce(sensitiveErr)
      .mockResolvedValueOnce({ text: 'ok' });

    await generateTextWithFallback({
      service: 'evaluator',
      contents: 'prompt',
      timeoutMs: 30_000,
    });

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('ApiError status=503'));
    for (const call of warnSpy.mock.calls) {
      expect(call.join(' ')).not.toContain('SENSITIVE_PROVIDER_PAYLOAD_AND_REQUEST_URL');
    }
  });

  it("does not attempt Flash when the remaining budget is below Google minimum", async () => {
    const startedAt = Date.now();
    mockGenerateContent.mockImplementation((req: any) => {
      const signal: AbortSignal | undefined = req.config?.abortSignal;
      if (req.model === 'gemini-4-hydrogen') {
        return new Promise((_resolve, reject) => {
          if (signal?.aborted) {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
            return;
          }
          signal?.addEventListener('abort', () => {
            const err = new Error('Hydrogen attempt aborted by signal');
            err.name = 'TimeoutError';
            reject(err);
          });
        });
      }
      return Promise.resolve({
        text: '{"fromFlash":true}',
        usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 10, totalTokenCount: 40 },
      });
    });

    await expect(
      generateTextWithFallback({
        service: 'evaluator',
        contents: 'prompt',
        timeoutMs: 120,
      })
    ).rejects.toThrow('Hydrogen attempt aborted by signal');

    const elapsedMs = Date.now() - startedAt;
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent.mock.calls[0][0].config.httpOptions.timeout).toBe(60);
    expect(mockGenerateContent.mock.calls[0][0].config.httpOptions.retryOptions).toEqual({ attempts: 1 });
    expect(elapsedMs).toBeLessThan(120);
  });

  it('does not trigger Flash fallback when caller AbortSignal cancels in-flight Hydrogen', async () => {
    const callerController = new AbortController();

    mockGenerateContent.mockImplementation((req: any) => {
      const signal: AbortSignal | undefined = req.config?.abortSignal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          const err = new Error('Caller cancelled');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    setTimeout(() => callerController.abort(), 15);

    await expect(
      generateTextWithFallback({
        service: 'interviewer',
        contents: 'prompt',
        config: { abortSignal: callerController.signal },
        timeoutMs: 5_000,
      })
    ).rejects.toThrow('Caller cancelled');

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('does not make any network call or fall back when API key is missing or placeholder', async () => {
    expect(isPlaceholderGeminiApiKey(undefined)).toBe(true);
    expect(isPlaceholderGeminiApiKey('')).toBe(true);
    expect(isPlaceholderGeminiApiKey('YOUR_GEMINI_KEY')).toBe(true);
    expect(isPlaceholderGeminiApiKey('AIzaSy...')).toBe(true);
    expect(isPlaceholderGeminiApiKey('AIzaSy...short')).toBe(true);
    expect(isPlaceholderGeminiApiKey('AIzaSyRealValidKey1234567890')).toBe(false);

    for (const badKey of [undefined, '', '   ', 'YOUR_GEMINI_KEY', 'AIzaSy...', 'AIzaSy...short']) {
      if (badKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = badKey;

      await expect(
        generateTextWithFallback({
          service: 'evaluator',
          contents: 'hi',
          timeoutMs: 15_000,
        })
      ).rejects.toThrow('GEMINI_API_KEY is not configured');

      expect(mockGoogleGenAIConstructor).not.toHaveBeenCalled();
      expect(mockGenerateContent).not.toHaveBeenCalled();
    }
  });

  it('allocates 50/50 (>= 10s each) on 22s, 30s, and 60s budgets and gives Flash actual remaining deadline', async () => {
    expect(PRIMARY_TIMEOUT_BUDGET_RATIO).toBe(0.5);
    expect(MIN_FALLBACK_TIMEOUT_MS).toBe(10_000);

    for (const [budget, expectedPrimary] of [
      [22_000, 11_000],
      [30_000, 15_000],
      [60_000, 30_000],
    ] as const) {
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockImplementationOnce(async () => {
          await new Promise((resolve) => setTimeout(resolve, 25));
          const err = new Error('Hydrogen timed out');
          err.name = 'TimeoutError';
          throw err;
        })
        .mockResolvedValueOnce({ text: 'ok' });

      const res = await generateTextWithFallback({
        service: 'interviewer',
        contents: 'prompt',
        timeoutMs: budget,
      });

      expect(res.modelUsed).toBe('gemini-3.8-flash');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      const primaryTimeout = mockGenerateContent.mock.calls[0][0].config.httpOptions.timeout;
      const fallbackTimeout = mockGenerateContent.mock.calls[1][0].config.httpOptions.timeout;
      expect(primaryTimeout).toBe(expectedPrimary);
      expect(primaryTimeout).toBeGreaterThanOrEqual(10_000);
      expect(fallbackTimeout).toBeGreaterThanOrEqual(10_000);
      expect(fallbackTimeout).toBeLessThanOrEqual(budget - 20);
    }
  });

  it('aborts in-flight Hydrogen on a 22s budget (11s) and runs Flash with >= 10s remaining', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    try {
      mockGenerateContent.mockImplementation((req: any) => {
        if (req.model === 'gemini-4-hydrogen') {
          const err = new Error('Hydrogen timed out');
          err.name = 'TimeoutError';
          return Promise.reject(err);
        }
        return Promise.resolve({ text: 'flash-ok' });
      });

      const res = await generateTextWithFallback({
        service: 'insights',
        contents: 'prompt',
        timeoutMs: 22_000,
      });

      expect(res.modelUsed).toBe('gemini-3.8-flash');
      expect(timeoutSpy).toHaveBeenNthCalledWith(1, 11_000);
      const secondCallTimeout = timeoutSpy.mock.calls[1][0];
      expect(secondCallTimeout).toBeGreaterThanOrEqual(10_000);
      expect(secondCallTimeout).toBeLessThanOrEqual(22_000);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  describe('all six text-generation services use the shared fallback mechanism', () => {
    it('configures required timeout constants (>= 22s) for all six services', () => {
      expect(EVALUATION_TIMEOUT_MS).toBe(60_000);
      expect(NEXT_QUESTION_TIMEOUT_MS).toBe(22_000);
      expect(RESUME_ANALYSIS_TIMEOUT_MS).toBe(22_000);
      expect(DEFAULT_RESUME_MATCH_TIMEOUT_MS).toBe(30_000);
      expect(INSIGHTS_TIMEOUT_MS).toBe(22_000);
      expect(GITHUB_SUMMARY_TIMEOUT_MS).toBe(22_000);
    });

    it('evaluator.service: Hydrogen succeeds, Hydrogen timeout -> Flash succeeds, and both fail', async () => {
      const validEval = JSON.stringify({
        summary: 'Solid technical answers.',
        scores: [
          {
            category: 'Problem Solving & Algorithms',
            score: 4,
            comment: 'Good complexity reasoning.',
            strengths: ['Identified O(n)'],
            improvements: ['Cover edge cases'],
            quote: 'I would use a hash map',
          },
          {
            category: 'Software Design & Architecture',
            score: 4,
            comment: 'Clean layering.',
            strengths: ['Clear separation'],
            improvements: ['Discuss caching'],
            quote: 'I would use a hash map',
          },
          {
            category: 'Technical Communication',
            score: 4,
            comment: 'Concise.',
            strengths: ['Direct'],
            improvements: ['Add examples'],
            quote: 'I would use a hash map',
          },
        ],
      });
      const input = {
        roleId: 'software-engineer',
        turns: [
          { speaker: 'AI' as const, text: 'How would you deduplicate items?' },
          { speaker: 'CANDIDATE' as const, text: 'I would use a hash map for O(n) lookup.' },
        ],
      };

      // 1. Hydrogen succeeds
      mockGenerateContent.mockResolvedValueOnce({
        text: validEval,
        usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 40, totalTokenCount: 130 },
      });
      const hRes = await evaluateTranscript(input);
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(hRes.modelUsed).toBe('gemini-4-hydrogen');

      // 2. Hydrogen times out -> Flash succeeds
      mockGenerateContent.mockReset();
      const timeoutErr = new Error('Hydrogen timed out');
      timeoutErr.name = 'TimeoutError';
      mockGenerateContent
        .mockRejectedValueOnce(timeoutErr)
        .mockResolvedValueOnce({
          text: validEval,
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
        });

      const res = await evaluateTranscript(input);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');
      expect(res.modelUsed).toBe('gemini-3.8-flash');
      expect(res.usageMetadata).toEqual({
        promptTokenCount: 100,
        candidatesTokenCount: 50,
        thoughtsTokenCount: undefined,
        totalTokenCount: 150,
      });

      // 3. Both fail
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockRejectedValueOnce(new Error('Hydrogen down'))
        .mockRejectedValueOnce(new Error('Flash down'));
      await expect(evaluateTranscript(input)).rejects.toThrow('Flash down');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('gemini.service (resume): Hydrogen succeeds, Hydrogen timeout -> Flash succeeds, and both fail -> heuristic', async () => {
      const resumePayload = JSON.stringify({
        looksLikeResume: true,
        name: 'Jane Doe',
        email: 'jane@example.com',
        skills: ['TypeScript'],
      });
      const resumeText = 'Jane Doe\njane@example.com\nSkills: TypeScript';

      // 1. Hydrogen succeeds
      mockGenerateContent.mockResolvedValueOnce({ text: resumePayload });
      const hRes = await analyzeResumeWithAI(resumeText);
      expect(hRes.source).toBe('ai');
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');

      // 2. Hydrogen times out -> Flash succeeds
      mockGenerateContent.mockReset();
      const timeoutErr = new Error('Hydrogen timed out');
      timeoutErr.name = 'TimeoutError';
      mockGenerateContent
        .mockRejectedValueOnce(timeoutErr)
        .mockResolvedValueOnce({ text: resumePayload });

      const aiRes = await analyzeResumeWithAI(resumeText);
      expect(aiRes.source).toBe('ai');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');

      // 3. Both fail -> heuristic fallback
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockRejectedValueOnce(new Error('Hydrogen error'))
        .mockRejectedValueOnce(new Error('Flash error'));

      const heuristicRes = await analyzeResumeWithAI(resumeText);
      expect(heuristicRes.source).toBe('heuristic');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('interviewer.service: Hydrogen succeeds, Hydrogen timeout -> Flash succeeds, and both fail', async () => {
      (prisma.session.findFirst as any).mockResolvedValue({
        id: 'sess-1',
        userId: 'user-1',
        role: 'software-engineer',
        status: 'LIVE',
        startedAt: new Date(),
        endedAt: null,
        createdAt: new Date(),
        resumeId: null,
      });
      (prisma.session.findMany as any).mockResolvedValue([]);
      (prisma.turn.findMany as any).mockResolvedValue([]);
      (prisma.turn.findFirst as any).mockResolvedValue(null);
      (prisma.turn.count as any).mockResolvedValue(0);
      (prisma.turn.create as any).mockImplementation(({ data }: any) => Promise.resolve({ id: 't1', ...data }));

      // 1. Hydrogen succeeds
      mockGenerateContent.mockResolvedValueOnce({ text: 'Explain event loop phases.' });
      const hTurn = await generateNextQuestion('sess-1', 'user-1');
      expect(hTurn.text).toBe('Explain event loop phases.');
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');

      // 2. Hydrogen times out -> Flash succeeds
      mockGenerateContent.mockReset();
      const timeoutErr = new Error('Hydrogen timed out');
      timeoutErr.name = 'TimeoutError';
      mockGenerateContent
        .mockRejectedValueOnce(timeoutErr)
        .mockResolvedValueOnce({ text: 'How do you design a rate limiter?' });

      const turn = await generateNextQuestion('sess-1', 'user-1');
      expect(turn.text).toBe('How do you design a rate limiter?');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');

      // 3. Both fail
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockRejectedValueOnce(new Error('Hydrogen error'))
        .mockRejectedValueOnce(new Error('Flash error'));
      await expect(generateNextQuestion('sess-1', 'user-1')).rejects.toThrow('Flash error');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('insights.service: Hydrogen succeeds, Hydrogen timeout -> Flash succeeds, and both fail', async () => {
      (prisma.session.findMany as any).mockResolvedValue([
        {
          id: 'sess-1',
          userId: 'user-1',
          role: 'software-engineer',
          status: 'ENDED',
          feedback: { status: 'ready', summary: 'Good', scores: [] },
          turns: [{ speaker: 'CANDIDATE', text: 'Used B-tree indexes.' }],
        },
      ]);
      (prisma.improvementPlan.findUnique as any).mockResolvedValue(null);
      (prisma.improvementPlan.upsert as any).mockImplementation(({ create }: any) => Promise.resolve(create));

      const insightsPayload = JSON.stringify({
        topics: [{ topic: 'DBMS', score: 3, summary: 'Needs index depth.' }],
      });

      // 1. Hydrogen succeeds
      mockGenerateContent.mockResolvedValueOnce({ text: insightsPayload });
      const hPlan = await refreshInsightsForUser('user-1');
      expect(hPlan.topics).toEqual([{ topic: 'DBMS', score: 3, summary: 'Needs index depth.' }]);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');

      // 2. Hydrogen times out -> Flash succeeds
      mockGenerateContent.mockReset();
      const timeoutErr = new Error('Hydrogen timed out');
      timeoutErr.name = 'TimeoutError';
      mockGenerateContent
        .mockRejectedValueOnce(timeoutErr)
        .mockResolvedValueOnce({ text: insightsPayload });

      const plan = await refreshInsightsForUser('user-1');
      expect(plan.topics).toEqual([{ topic: 'DBMS', score: 3, summary: 'Needs index depth.' }]);
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');

      // 3. Both fail
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockRejectedValueOnce(new Error('Hydrogen error'))
        .mockRejectedValueOnce(new Error('Flash error'));
      await expect(refreshInsightsForUser('user-1')).rejects.toThrow('Flash error');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('resume-match.service: Hydrogen succeeds, Hydrogen timeout -> Flash succeeds, and both fail -> keyword scorer', async () => {
      const validMatch = JSON.stringify({
        categories: [
          { category: 'Skills match', score: 85, comment: 'Strong TS' },
          { category: 'Experience relevance', score: 80, comment: 'Relevant' },
          { category: 'Keyword coverage', score: 75, comment: 'Good' },
          { category: 'Education and credentials', score: 90, comment: 'CS degree' },
        ],
        matchedKeywords: ['TypeScript'],
        missingKeywords: ['Kubernetes'],
        strengths: ['TypeScript'],
        gaps: ['Kubernetes'],
        suggestions: ['Add k8s'],
      });

      // 1. Hydrogen succeeds
      mockGenerateContent.mockResolvedValueOnce({ text: validMatch });
      const hMatch = await matchResumeWithJobDescription(
        { extractedText: 'TypeScript engineer' },
        'Looking for TypeScript and Kubernetes'
      );
      expect(hMatch.source).toBe('ai');
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');

      // 2. Hydrogen times out -> Flash succeeds
      mockGenerateContent.mockReset();
      const timeoutErr = new Error('Hydrogen timed out');
      timeoutErr.name = 'TimeoutError';
      mockGenerateContent
        .mockRejectedValueOnce(timeoutErr)
        .mockResolvedValueOnce({ text: validMatch });

      const aiMatch = await matchResumeWithJobDescription(
        { extractedText: 'TypeScript engineer' },
        'Looking for TypeScript and Kubernetes'
      );
      expect(aiMatch.source).toBe('ai');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');

      // 3. Both fail -> keyword fallback
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockRejectedValueOnce(new Error('Hydrogen error'))
        .mockRejectedValueOnce(new Error('Flash error'));

      const kwMatch = await matchResumeWithJobDescription(
        { extractedText: 'TypeScript engineer' },
        'Looking for TypeScript and Kubernetes'
      );
      expect(kwMatch.source).toBe('keywords');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('github.service: Hydrogen succeeds, Hydrogen timeout -> Flash succeeds, and both fail -> deterministic summary', async () => {
      const contributions = [
        {
          repoName: 'org/repo',
          repoUrl: 'https://github.com/org/repo',
          repoStars: 100,
          title: 'Add caching layer',
          prNumber: 42,
          prUrl: 'https://github.com/org/repo/pull/42',
          merged: true,
          additions: 50,
          deletions: 10,
          filesChanged: 2,
          changedFileNames: ['src/cache.ts'],
        },
      ];
      const summaryPayload = JSON.stringify({
        summaries: [{ id: 'org/repo#42', summary: 'Implemented Redis caching layer in src/cache.ts.' }],
      });

      // 1. Hydrogen succeeds
      mockGenerateContent.mockResolvedValueOnce({ text: summaryPayload });
      const hRes = await summarizeMeaningfulContributions(contributions);
      expect(hRes.get('org/repo#42')).toBe('Implemented Redis caching layer in src/cache.ts.');
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');

      // 2. Hydrogen times out -> Flash succeeds
      mockGenerateContent.mockReset();
      const timeoutErr = new Error('Hydrogen timed out');
      timeoutErr.name = 'TimeoutError';
      mockGenerateContent
        .mockRejectedValueOnce(timeoutErr)
        .mockResolvedValueOnce({ text: summaryPayload });

      const res = await summarizeMeaningfulContributions(contributions);
      expect(res.get('org/repo#42')).toBe('Implemented Redis caching layer in src/cache.ts.');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
      expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');

      // 3. Both fail -> deterministic fallback
      mockGenerateContent.mockReset();
      mockGenerateContent
        .mockRejectedValueOnce(new Error('Hydrogen error'))
        .mockRejectedValueOnce(new Error('Flash error'));

      const fallbackRes = await summarizeMeaningfulContributions(contributions);
      expect(fallbackRes.get('org/repo#42')).toContain('Merged PR #42 in org/repo');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });
  });
});
