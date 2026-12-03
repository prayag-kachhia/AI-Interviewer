import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import type { MeResponse } from '../types';

const mockGetSession = vi.fn();

vi.mock('./supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
    },
  },
}));

import api, {
  createResumeMatch,
  createSession,
  deleteResumeMatch,
  deleteSession,
  deleteUserAccount,
  endSession,
  exportMyData,
  getAdminStats,
  getFeedback,
  getInsights,
  getLatestResume,
  getMe,
  getMyGithubContributions,
  getResumeMatches,
  getRoles,
  getSession,
  getSessions,
  getVoiceToken,
  postNextQuestion,
  postTurn,
  retryFeedback,
  updateRoadmapProgress,
  updateSessionKeep,
  uploadResume,
} from './api';

describe('lib/api', () => {
  const originalAdapter = api.defaults.adapter;
  let capturedConfigs: InternalAxiosRequestConfig[] = [];
  let nextResponseData: unknown = { success: true };

  beforeEach(() => {
    capturedConfigs = [];
    nextResponseData = { success: true };
    mockGetSession.mockReset();
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-123' } } });

    const adapter: AxiosAdapter = async (config) => {
      capturedConfigs.push(config);
      return {
        data: nextResponseData,
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };
    api.defaults.adapter = adapter;
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  describe('auth request interceptor', () => {
    it('attaches Bearer token when Supabase session has access_token', async () => {
      await getMe();
      expect(capturedConfigs).toHaveLength(1);
      expect(capturedConfigs[0].headers.Authorization).toBe('Bearer tok-123');
    });

    it('omits Authorization header when session is null', async () => {
      mockGetSession.mockResolvedValueOnce({ data: { session: null } });
      await getMe();
      expect(capturedConfigs[0].headers.Authorization).toBeUndefined();
    });

    it('logs error and proceeds without Authorization header if getSession rejects', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetSession.mockRejectedValueOnce(new Error('storage failure'));

      await getMe();

      expect(errorSpy).toHaveBeenCalledWith(
        'Unable to read Supabase session:',
        expect.any(Error)
      );
      expect(capturedConfigs[0].headers.Authorization).toBeUndefined();
    });
  });

  describe('getMe', () => {
    it('requests /auth/me and returns a typed MeResponse', async () => {
      const payload: MeResponse = {
        success: true,
        data: {
          id: 'user-1',
          supabaseUserId: 'sb-1',
          name: 'Ada Lovelace',
          email: 'ada@example.com',
          isAdmin: false,
          githubUsername: 'adalovelace',
        },
      };

      const getSpy = vi.spyOn(api, 'get').mockResolvedValueOnce({ data: payload });

      const result = await getMe();

      expect(getSpy).toHaveBeenCalledWith('/auth/me');
      expect(result).toEqual(payload);
      expectTypeOf(result).toEqualTypeOf<MeResponse>();
      if (result.success) {
        expect(result.data.email).toBe('ada@example.com');
      }
    });

    it('narrows error responses when success is false', async () => {
      const errorPayload: MeResponse = {
        success: false,
        message: 'User not found',
      };

      vi.spyOn(api, 'get').mockResolvedValueOnce({ data: errorPayload });

      const result = await getMe();

      expect(result).toEqual(errorPayload);
      if (!result.success) {
        expectTypeOf(result.message).toEqualTypeOf<string>();
        expect(result.message).toBe('User not found');
      }
    });
  });

  describe('resume and resume-match endpoints', () => {
    it('uploads a resume as multipart FormData', async () => {
      const file = new File(['pdf'], 'resume.pdf', { type: 'application/pdf' });
      nextResponseData = { success: true, data: { resumeId: 'r1' } };

      const res = await uploadResume(file);

      expect(res).toEqual({ success: true, data: { resumeId: 'r1' } });
      expect(capturedConfigs[0].method).toBe('post');
      expect(capturedConfigs[0].url).toBe('/resume/analyze');
      expect(capturedConfigs[0].data).toBeInstanceOf(FormData);
      expect((capturedConfigs[0].data as FormData).get('resume')).toBe(file);
    });

    it('fetches latest resume', async () => {
      nextResponseData = { success: true, data: { resumeId: 'r1' } };
      const res = await getLatestResume();
      expect(res).toEqual({ success: true, data: { resumeId: 'r1' } });
      expect(capturedConfigs[0].method).toBe('get');
      expect(capturedConfigs[0].url).toBe('/resume/latest');
    });

    it('creates, lists, and deletes resume matches', async () => {
      nextResponseData = { success: true, data: { id: 'm1' } };
      const created = await createResumeMatch('r1', { jobDescription: 'TypeScript engineer' });
      expect(created).toEqual({ success: true, data: { id: 'm1' } });
      expect(capturedConfigs[0].method).toBe('post');
      expect(capturedConfigs[0].url).toBe('/resume/r1/matches');
      expect(JSON.parse(capturedConfigs[0].data as string)).toEqual({
        jobDescription: 'TypeScript engineer',
      });

      nextResponseData = { success: true, data: [] };
      const list = await getResumeMatches('r1');
      expect(list).toEqual({ success: true, data: [] });
      expect(capturedConfigs[1].method).toBe('get');
      expect(capturedConfigs[1].url).toBe('/resume/r1/matches');

      const del = await deleteResumeMatch('r1', 'm1');
      expect(del).toEqual({ success: true });
      expect(capturedConfigs[2].method).toBe('delete');
      expect(capturedConfigs[2].url).toBe('/resume/r1/matches/m1');
    });
  });

  describe('user, account, github, and admin endpoints', () => {
    it('deletes user account and returns confirmation payload', async () => {
      const res = await deleteUserAccount();
      expect(capturedConfigs[0].method).toBe('delete');
      expect(capturedConfigs[0].url).toBe('/auth/account');
      expect(res).toEqual({ success: true, message: 'Account deleted successfully' });
    });

    it('exports personal data with blob responseType', async () => {
      const blob = new Blob(['{}'], { type: 'application/json' });
      nextResponseData = blob;

      const res = await exportMyData();
      expect(res).toBe(blob);
      expect(capturedConfigs[0].method).toBe('get');
      expect(capturedConfigs[0].url).toBe('/me/export');
      expect(capturedConfigs[0].responseType).toBe('blob');
    });

    it('fetches and validates GitHub contributions summary', async () => {
      const summary = {
        linked: true,
        login: 'octocat',
        pending: false,
        fetchedAt: '2026-12-01T00:00:00.000Z',
        meaningfulCount: 1,
        repoCount: 1,
        repositories: ['org/repo'],
        contributions: [
          {
            repoName: 'org/repo',
            repoUrl: 'https://github.com/org/repo',
            repoStars: 42,
            title: 'Fix bug',
            prNumber: 10,
            prUrl: 'https://github.com/org/repo/pull/10',
            merged: true,
            additions: 20,
            deletions: 5,
            filesChanged: 2,
            summary: 'Fixed a concurrency issue',
          },
        ],
      };
      nextResponseData = { success: true, data: summary };

      const res = await getMyGithubContributions();
      expect(res).toEqual(summary);
      expect(capturedConfigs[0].url).toBe('/me/github');
    });

    it('fetches admin stats', async () => {
      nextResponseData = { success: true, data: { totalUsers: 5 } };
      const res = await getAdminStats();
      expect(res).toEqual({ success: true, data: { totalUsers: 5 } });
      expect(capturedConfigs[0].url).toBe('/admin/stats');
    });
  });

  describe('session, turn, voice, feedback, and insights endpoints', () => {
    it('handles session CRUD and keep flag endpoints', async () => {
      await getRoles();
      expect(capturedConfigs[0].url).toBe('/sessions/roles');

      await getSessions();
      expect(capturedConfigs[1].url).toBe('/sessions');

      await createSession({ roleId: 'software-engineer', mode: 'voice' });
      expect(capturedConfigs[2].method).toBe('post');
      expect(capturedConfigs[2].url).toBe('/sessions');

      await getSession('s1');
      expect(capturedConfigs[3].method).toBe('get');
      expect(capturedConfigs[3].url).toBe('/sessions/s1');

      await deleteSession('s1');
      expect(capturedConfigs[4].method).toBe('delete');
      expect(capturedConfigs[4].url).toBe('/sessions/s1');

      await updateSessionKeep('s1', true);
      expect(capturedConfigs[5].method).toBe('patch');
      expect(capturedConfigs[5].url).toBe('/sessions/s1/keep');
      expect(JSON.parse(capturedConfigs[5].data as string)).toEqual({ keep: true });
    });

    it('posts turns with and without latencyMs', async () => {
      await postTurn('s1', 'CANDIDATE', 'Hello');
      expect(JSON.parse(capturedConfigs[0].data as string)).toEqual({
        speaker: 'CANDIDATE',
        text: 'Hello',
      });

      await postTurn('s1', 'AI', 'Follow up', 420);
      expect(JSON.parse(capturedConfigs[1].data as string)).toEqual({
        speaker: 'AI',
        text: 'Follow up',
        latencyMs: 420,
      });
    });

    it('requests next question with and without remainingSeconds', async () => {
      await postNextQuestion('s1');
      expect(capturedConfigs[0].url).toBe('/sessions/s1/next-question');
      expect(capturedConfigs[0].data).toBeUndefined();

      await postNextQuestion('s1', 95);
      expect(JSON.parse(capturedConfigs[1].data as string)).toEqual({ remainingSeconds: 95 });
    });

    it('ends session with and without endReason', async () => {
      await endSession('s1');
      expect(capturedConfigs[0].url).toBe('/sessions/s1/end');
      expect(capturedConfigs[0].data).toBeUndefined();

      await endSession('s1', 'candidate_ended');
      expect(JSON.parse(capturedConfigs[1].data as string)).toEqual({
        endReason: 'candidate_ended',
      });
    });

    it('mints voice token and parses feedback, retryFeedback, insights, and roadmap progress', async () => {
      nextResponseData = { success: true, data: { token: 'ephemeral-token' } };
      expect(await getVoiceToken('s1')).toBe('ephemeral-token');
      expect(capturedConfigs[0].url).toBe('/sessions/s1/voice-token');

      const validFeedback = { sessionId: 's1', status: 'ready', summary: 'Good work', scores: [] };
      nextResponseData = { success: true, data: validFeedback };
      expect(await getFeedback('s1')).toEqual(validFeedback);
      expect(capturedConfigs[1].url).toBe('/sessions/s1/feedback');

      const pendingFeedback = { sessionId: 's1', status: 'pending' };
      nextResponseData = { success: true, data: pendingFeedback };
      expect(await retryFeedback('s1')).toEqual(pendingFeedback);
      expect(capturedConfigs[2].method).toBe('post');
      expect(capturedConfigs[2].url).toBe('/sessions/s1/feedback/retry');

      const validPlan = {
        userId: 'u1',
        topics: [{ topic: 'DSA', score: 4 }],
        plan: [],
      };
      nextResponseData = { success: true, data: validPlan };
      expect(await getInsights()).toEqual(validPlan);
      expect(capturedConfigs[3].url).toBe('/insights');

      expect(await updateRoadmapProgress('act-1')).toEqual(validPlan);
      expect(JSON.parse(capturedConfigs[4].data as string)).toEqual({
        actionId: 'act-1',
        completed: true,
      });

      expect(await updateRoadmapProgress('act-1', false)).toEqual(validPlan);
      expect(JSON.parse(capturedConfigs[5].data as string)).toEqual({
        actionId: 'act-1',
        completed: false,
      });
    });
  });
});
