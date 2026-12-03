import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { generateContent, GoogleGenAIMock } = vi.hoisted(() => {
  const generateContent = vi.fn();
  return {
    generateContent,
    GoogleGenAIMock: vi.fn(
      class {
        models = { generateContent };
        constructor(public options: unknown) {}
      }
    ),
  };
});

vi.mock('@google/genai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: GoogleGenAIMock,
}));
vi.mock('../db', () => ({ default: {} }));
vi.mock('../services/session.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/session.service')>()),
  getOwnedSession: vi.fn(),
  assertSessionActive: vi.fn(),
  listTurns: vi.fn(),
  addTurn: vi.fn(),
}));
vi.mock('../services/briefing.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/briefing.service')>()),
  briefingFor: vi.fn(),
}));
vi.mock('../services/feedback.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/feedback.service')>()),
  recordNextQuestionUsage: vi.fn(),
}));

import { generateNextQuestion } from '../services/interviewer.service';
import { addTurn, getOwnedSession, listTurns } from '../services/session.service';
import { briefingFor } from '../services/briefing.service';
import { recordNextQuestionUsage } from '../services/feedback.service';
import { analyzeResumeWithAI } from '../services/gemini.service';
import { buildEvaluationPrompt } from '../services/evaluator.service';
import { UnknownRoleError } from '../services/rubrics';

const session = { id: 's-1', userId: 'u-1', status: 'LIVE' };

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('generateNextQuestion through the real Gemini call', () => {
  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    vi.mocked(getOwnedSession).mockResolvedValue(session as never);
    vi.mocked(listTurns).mockResolvedValue([] as never);
    vi.mocked(briefingFor).mockResolvedValue('You are the interviewer.' as never);
    vi.mocked(addTurn).mockImplementation(async (_sid, _uid, speaker, text) => ({ speaker, text }) as never);
  });

  it('cleans the question, records only the known token counts, and saves an AI turn', async () => {
    generateContent.mockResolvedValue({
      text: '  Interviewer: "What is a closure?"  ',
      usageMetadata: {
        promptTokenCount: 120,
        candidatesTokenCount: 9,
        thoughtsTokenCount: 4,
        totalTokenCount: 133,
        cachedContentTokenCount: 50,
      },
    });

    const turn = await generateNextQuestion('s-1', 'u-1');

    expect(GoogleGenAIMock).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'test-key' })
    );
    expect(generateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({ temperature: 0.7, abortSignal: expect.any(AbortSignal) }),
      })
    );
    expect(recordNextQuestionUsage).toHaveBeenCalledWith(
      's-1',
      {
        promptTokenCount: 120,
        candidatesTokenCount: 9,
        thoughtsTokenCount: 4,
        totalTokenCount: 133,
      },
      'gemini-4-hydrogen'
    );
    expect(addTurn).toHaveBeenCalledWith('s-1', 'u-1', 'AI', 'What is a closure?');
    expect(turn).toEqual({ speaker: 'AI', text: 'What is a closure?' });
  });

  it('treats a reply with no text as an empty question and saves nothing', async () => {
    generateContent.mockResolvedValue({ text: undefined });

    await expect(generateNextQuestion('s-1', 'u-1')).rejects.toThrow('Generated question was empty');
    expect(recordNextQuestionUsage).not.toHaveBeenCalled();
    expect(addTurn).not.toHaveBeenCalled();
  });

  it('briefs with only the GitHub hints that were given', async () => {
    const generate = vi.fn().mockResolvedValue('Tell me about your fork of the parser.');

    await generateNextQuestion('s-1', 'u-1', {
      isGitHubUser: true,
      supabaseUserId: 'sb-9',
      generate,
    });

    expect(briefingFor).toHaveBeenCalledWith(session, { isGitHubUser: true, supabaseUserId: 'sb-9' });
    expect(generateContent).not.toHaveBeenCalled();
    expect(addTurn).toHaveBeenCalledWith(
      's-1',
      'u-1',
      'AI',
      'Tell me about your fork of the parser.'
    );
  });
});

describe('analyzeResumeWithAI fallbacks', () => {
  const resumeText = [
    'Asha Rao',
    'asha@example.com',
    'Skills',
    'TypeScript, React, Node.js',
    'Experience',
    '- Software intern at Acme, built React dashboards',
    'Education',
    'B.Tech in Computer Science, DA-IICT',
  ].join('\n');

  it('treats a short key that starts with the AIzaSy... placeholder as unconfigured', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'AIzaSy...abc');
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    const result = await analyzeResumeWithAI(resumeText);

    expect(GoogleGenAIMock).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith(
      '[AI Service] Using intelligent heuristic resume analyzer (no external Gemini API key configured).'
    );
    expect(result.source).toBe('heuristic');
  });

  it('falls back to the heuristic parser when Gemini returns no text', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'real-looking-test-key-123456');
    generateContent.mockResolvedValue({ text: undefined });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await analyzeResumeWithAI(resumeText);

    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      '[AI Service] Gemini resume analysis failed; using the heuristic parser instead:',
      expect.stringMatching(/JSON/)
    );
    expect(result.source).toBe('heuristic');
    expect(result.profile.email).toBe('asha@example.com');
  });

  it('logs a rejection that carries no message as-is', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'real-looking-test-key-123456');
    generateContent.mockRejectedValue('quota exceeded');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await analyzeResumeWithAI(resumeText);

    expect(error).toHaveBeenCalledWith(
      '[AI Service] Gemini resume analysis failed; using the heuristic parser instead:',
      'quota exceeded'
    );
    expect(result.source).toBe('heuristic');
  });
});

describe('buildEvaluationPrompt', () => {
  it('rejects a role that is neither in the role list nor in the rubrics', () => {
    expect(() =>
      buildEvaluationPrompt({
        roleId: 'underwater-basket-weaver',
        turns: [{ speaker: 'CANDIDATE', text: 'Hello' }],
        difficulty: 'basic',
      })
    ).toThrow(UnknownRoleError);
  });
});
