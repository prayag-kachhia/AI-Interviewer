import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock('@google/genai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: vi.fn(
    class {
      models = { generateContent };
      constructor(public options: unknown) {}
    }
  ),
}));
vi.mock('../db', () => ({ default: {} }));
vi.mock('../services/session.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/session.service')>()),
  getOwnedSession: vi.fn(),
  assertSessionActive: vi.fn(),
  listTurns: vi.fn(),
}));
vi.mock('../services/briefing.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/briefing.service')>()),
  briefingFor: vi.fn(),
}));

import { generateNextQuestion, InterviewerTimeoutError } from '../services/interviewer.service';
import { getOwnedSession, isSessionExpired, listTurns } from '../services/session.service';
import { briefingFor } from '../services/briefing.service';
import { mintVoiceToken, VoiceProviderTimeoutError } from '../services/voice-provider.service';
import { isMonthlySpendingCapError } from '../services/job-queue.service';
import { matchResumeWithJobDescription } from '../services/resume-match.service';

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warnSpy.mockRestore();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('interviewer.service: the Gemini call behind generateNextQuestion', () => {
  beforeEach(() => {
    vi.mocked(getOwnedSession).mockResolvedValue({ id: 's-1', userId: 'u-1', status: 'LIVE' } as never);
    vi.mocked(listTurns).mockResolvedValue([] as never);
    vi.mocked(briefingFor).mockResolvedValue('You are the interviewer.' as never);
  });

  it('refuses to call Gemini without an API key', async () => {
    vi.stubEnv('GEMINI_API_KEY', '   ');

    await expect(generateNextQuestion('s-1', 'u-1')).rejects.toThrow(
      'GEMINI_API_KEY is not configured'
    );
    expect(generateContent).not.toHaveBeenCalled();
  });

  it.each(['TimeoutError', 'AbortError'])(
    'reports a %s from the abort signal as an interviewer timeout',
    async (name) => {
      vi.stubEnv('GEMINI_API_KEY', 'test-key');
      const aborted = new Error('The operation was aborted');
      aborted.name = name;
      generateContent.mockRejectedValue(aborted);

      await expect(generateNextQuestion('s-1', 'u-1')).rejects.toBeInstanceOf(
        InterviewerTimeoutError
      );
    }
  );

  it('passes any other Gemini failure through unchanged', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const quota = new Error('RESOURCE_EXHAUSTED');
    generateContent.mockRejectedValue(quota);

    await expect(generateNextQuestion('s-1', 'u-1')).rejects.toBe(quota);
  });
});

describe('voice-provider.service: mintVoiceToken failures', () => {
  const okResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  it.each([
    ['an empty token name', { name: '' }],
    ['a non-string token name', { name: 42 }],
    ['no token name', { token: 'abc' }],
  ])('rejects a provider reply with %s', async (_label, body) => {
    const fetchFn = vi.fn().mockResolvedValue(okResponse(body));

    await expect(mintVoiceToken({ apiKey: 'k', fetchFn })).rejects.toThrow(
      'Voice provider response did not contain a valid token string'
    );
  });

  it('reports a non-2xx reply with its status and body for the server log', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('model overloaded', { status: 503 }));

    await expect(mintVoiceToken({ apiKey: 'k', fetchFn })).rejects.toThrow(
      'Voice provider token request failed with status 503: model overloaded'
    );
  });

  it('rethrows a network failure that is not a timeout', async () => {
    const reset = new Error('ECONNRESET');
    const fetchFn = vi.fn().mockRejectedValue(reset);

    await expect(mintVoiceToken({ apiKey: 'k', fetchFn })).rejects.toBe(reset);
  });

  it('keeps an existing VoiceProviderTimeoutError a timeout', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new VoiceProviderTimeoutError());

    await expect(mintVoiceToken({ apiKey: 'k', fetchFn })).rejects.toBeInstanceOf(
      VoiceProviderTimeoutError
    );
  });

  it('uses the global fetch when no fetchFn is given', async () => {
    const globalFetch = vi.fn().mockResolvedValue(okResponse({ name: 'auth_tokens/abc' }));
    vi.stubGlobal('fetch', globalFetch);

    await expect(mintVoiceToken({ apiKey: 'k' })).resolves.toBe('auth_tokens/abc');
    expect(globalFetch).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
      expect.objectContaining({ method: 'POST' })
    );
  });
});

describe('session.service: isSessionExpired', () => {
  it('never treats a session that is no longer LIVE as expired', () => {
    const longAgo = new Date('2020-01-01T00:00:00Z');

    expect(isSessionExpired({ status: 'ENDED', startedAt: longAgo })).toBe(false);
    expect(isSessionExpired({ status: 'LIVE', startedAt: longAgo })).toBe(true);
  });
});

describe('job-queue.service: isMonthlySpendingCapError on malformed provider errors', () => {
  it('still reads the raw text of a truncated JSON error body', () => {
    expect(
      isMonthlySpendingCapError({ status: 429, message: '{"error": "monthly billing cap exceeded"' })
    ).toBe(true);
    expect(isMonthlySpendingCapError({ status: 429, message: '{"error": "too many requests"' })).toBe(
      false
    );
  });

  it('skips non-text entries in error details', () => {
    expect(
      isMonthlySpendingCapError({ status: 429, details: [42, null, 'Spending cap reached'] })
    ).toBe(true);
    expect(isMonthlySpendingCapError({ status: 429, details: [42, true] })).toBe(false);
  });
});

describe('resume-match.service: the real Gemini grader', () => {
  it('falls back to the keyword scorer when Gemini returns no text', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'real-looking-test-key-123456');
    generateContent.mockResolvedValue({ text: undefined });

    const result = await matchResumeWithJobDescription(
      { extractedText: 'TypeScript React Node.js engineer' },
      'We need a TypeScript and React developer'
    );

    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('keywords');
    expect(warnSpy).toHaveBeenCalledWith(
      '[ResumeMatchService] Gemini grading failed or unavailable; falling back to keyword scorer:',
      'Gemini response was not valid JSON'
    );
  });
});
