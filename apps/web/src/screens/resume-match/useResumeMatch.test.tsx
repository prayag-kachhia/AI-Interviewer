import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JOB_DESCRIPTION_MAX, type ResumeMatch } from '@interview/contracts';
import { MAX_SAVED_MATCHES, useResumeMatch } from './useResumeMatch';
import * as api from '../../lib/api';

vi.mock('../../lib/api', () => ({
  getLatestResume: vi.fn(),
  getResumeMatches: vi.fn(),
  createResumeMatch: vi.fn(),
  deleteResumeMatch: vi.fn(),
}));

const mockResume = {
  resumeId: 'res-1',
  fileName: 'resume.pdf',
  createdAt: '2026-12-01T10:00:00.000Z',
  profile: {
    name: 'Jane Doe',
    email: 'jane@example.com',
    phone: '',
    summary: 'Engineer',
    education: [],
    skills: ['TypeScript'],
    projects: [],
    experience: [],
    certifications: [],
    achievements: [],
    languages: [],
  },
};

function makeMatch(id: string): ResumeMatch {
  return {
    id,
    resumeId: 'res-1',
    jobDescription: `JD for ${id}`,
    score: 80,
    source: 'ai',
    categories: [
      { category: 'Skills match', score: 80, comment: 'Good' },
      { category: 'Experience relevance', score: 80, comment: 'Good' },
      { category: 'Keyword coverage', score: 80, comment: 'Good' },
      { category: 'Education and credentials', score: 80, comment: 'Good' },
    ],
    matchedKeywords: ['TypeScript'],
    missingKeywords: [],
    strengths: ['Strong TS'],
    gaps: [],
    suggestions: [],
    createdAt: '2026-12-01T10:00:00.000Z',
  };
}

describe('useResumeMatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('treats 404 AxiosError when loading resume as empty state without error', async () => {
    const err = new AxiosError('Not Found', undefined, undefined, undefined, {
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config: {} as never,
      data: { message: 'No resume' },
    });
    vi.mocked(api.getLatestResume).mockRejectedValueOnce(err);

    const { result } = renderHook(() => useResumeMatch());

    await waitFor(() => expect(result.current.loadingResume).toBe(false));
    expect(result.current.resume).toBeNull();
    expect(result.current.resumeError).toBeNull();
  });

  it('treats plain object 404 response as empty state and surfaces non-404 errors across shapes', async () => {
    vi.mocked(api.getLatestResume).mockRejectedValueOnce({ response: { status: 404 } });
    const first = renderHook(() => useResumeMatch());
    await waitFor(() => expect(first.result.current.loadingResume).toBe(false));
    expect(first.result.current.resumeError).toBeNull();

    const axiosWithMsg = new AxiosError('Network Error', undefined, undefined, undefined, {
      status: 500,
      statusText: 'Error',
      headers: {},
      config: {} as never,
      data: { message: 'Server exploded' },
    });
    vi.mocked(api.getLatestResume).mockRejectedValueOnce(axiosWithMsg);
    const second = renderHook(() => useResumeMatch());
    await waitFor(() => expect(second.result.current.loadingResume).toBe(false));
    expect(second.result.current.resumeError).toBe('Server exploded');

    const axiosWithoutMsg = new AxiosError('Network down');
    vi.mocked(api.getLatestResume).mockRejectedValueOnce(axiosWithoutMsg);
    const third = renderHook(() => useResumeMatch());
    await waitFor(() => expect(third.result.current.loadingResume).toBe(false));
    expect(third.result.current.resumeError).toBe('Network down');

    vi.mocked(api.getLatestResume).mockRejectedValueOnce(new Error('Plain error'));
    const fourth = renderHook(() => useResumeMatch());
    await waitFor(() => expect(fourth.result.current.loadingResume).toBe(false));
    expect(fourth.result.current.resumeError).toBe('Plain error');

    vi.mocked(api.getLatestResume).mockRejectedValueOnce('unknown failure');
    const fifth = renderHook(() => useResumeMatch());
    await waitFor(() => expect(fifth.result.current.loadingResume).toBe(false));
    expect(fifth.result.current.resumeError).toBe('Unable to load resume profile.');
  });

  it('does not update state after unmount during resume or match loading', async () => {
    let resolveResume!: (val: unknown) => void;
    vi.mocked(api.getLatestResume).mockImplementationOnce(
      () => new Promise((resolve) => { resolveResume = resolve; }) as never
    );

    const { unmount } = renderHook(() => useResumeMatch());
    unmount();
    resolveResume({ success: true, data: mockResume });
    await Promise.resolve();

    let rejectResume!: (err: unknown) => void;
    vi.mocked(api.getLatestResume).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectResume = reject; }) as never
    );
    const second = renderHook(() => useResumeMatch());
    second.unmount();
    rejectResume(new Error('late'));
    await Promise.resolve();

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    let resolveMatches!: (val: unknown) => void;
    vi.mocked(api.getResumeMatches).mockImplementationOnce(
      () => new Promise((resolve) => { resolveMatches = resolve; }) as never
    );
    const third = renderHook(() => useResumeMatch());
    await waitFor(() => expect(api.getResumeMatches).toHaveBeenCalled());
    third.unmount();
    resolveMatches({ success: true, data: [makeMatch('m1')] });
    await Promise.resolve();

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    let rejectMatches!: (err: unknown) => void;
    vi.mocked(api.getResumeMatches).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectMatches = reject; }) as never
    );
    const fourth = renderHook(() => useResumeMatch());
    await waitFor(() => expect(api.getResumeMatches).toHaveBeenCalledTimes(2));
    fourth.unmount();
    rejectMatches(new Error('late matches error'));
    await Promise.resolve();
  });

  it('handles match history non-array response, 20-item cap, and load errors', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({ success: false } as never);

    const first = renderHook(() => useResumeMatch());
    await waitFor(() => expect(first.result.current.loadingMatches).toBe(false));
    expect(first.result.current.matches).toEqual([]);
    expect(first.result.current.matchesError).toBeNull();

    const twentyFive = Array.from({ length: 25 }, (_, i) => makeMatch(`m-${i}`));
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({ success: true, data: twentyFive });

    const second = renderHook(() => useResumeMatch());
    await waitFor(() => expect(second.result.current.matches).toHaveLength(MAX_SAVED_MATCHES));
    expect(second.result.current.loadingMatches).toBe(false);
    expect(second.result.current.activeMatch?.id).toBe('m-0');

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    vi.mocked(api.getResumeMatches).mockRejectedValueOnce({
      response: { data: { message: 'DB timeout' } },
    });

    const third = renderHook(() => useResumeMatch());
    await waitFor(() => expect(third.result.current.matchesError).toBe('DB timeout'));
    expect(third.result.current.loadingMatches).toBe(false);
    expect(third.result.current.matches).toEqual([]);
  });

  it('validates job description, guards duplicate submits, and handles API errors on check fit', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: false });
    const noResume = renderHook(() => useResumeMatch());
    await waitFor(() => expect(noResume.result.current.loadingResume).toBe(false));

    await act(async () => {
      await noResume.result.current.handleCheckFit();
    });
    expect(noResume.result.current.submitError).toBe('Job description is required.');

    act(() => {
      noResume.result.current.setJobDescription('a'.repeat(JOB_DESCRIPTION_MAX + 1));
    });
    await act(async () => {
      await noResume.result.current.handleCheckFit();
    });
    expect(noResume.result.current.submitError).toContain('4,000 characters');

    act(() => {
      noResume.result.current.setJobDescription('Valid job description');
    });
    await act(async () => {
      await noResume.result.current.handleCheckFit();
    });
    expect(noResume.result.current.submitError).toBe('Please upload a resume first.');

    // With resume loaded: cover concurrent submit guard, success: false, and success prepend/dedupe
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [makeMatch('m1'), makeMatch('m2')],
    });
    const { result } = renderHook(() => useResumeMatch());
    await waitFor(() => expect(result.current.loadingMatches).toBe(false));

    let resolveCreate!: (v: unknown) => void;
    vi.mocked(api.createResumeMatch).mockImplementationOnce(
      () => new Promise((resolve) => { resolveCreate = resolve; }) as never
    );

    act(() => {
      result.current.setJobDescription('Role A');
    });

    let p1!: Promise<void>;
    act(() => {
      p1 = result.current.handleCheckFit();
    });
    // Second call while submitting is true should short-circuit
    await act(async () => {
      await result.current.handleCheckFit();
    });
    expect(api.createResumeMatch).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate({ success: false, message: 'Custom failure' });
      await p1;
    });
    expect(result.current.submitError).toBe('Custom failure');

    // success: false without message uses fallback
    vi.mocked(api.createResumeMatch).mockResolvedValueOnce({ success: false } as never);
    await act(async () => {
      await result.current.handleCheckFit();
    });
    expect(result.current.submitError).toBe('Failed to match resume with job description.');

    // Rejected create preserves jobDescription and surfaces error
    vi.mocked(api.createResumeMatch).mockRejectedValueOnce(new Error('Match API failed'));
    await act(async () => {
      await result.current.handleCheckFit();
    });
    expect(result.current.submitError).toBe('Match API failed');
    expect(result.current.jobDescription).toBe('Role A');

    // Successful create updates existing match without duplicating
    const updatedM2 = { ...makeMatch('m2'), score: 95 };
    vi.mocked(api.createResumeMatch).mockResolvedValueOnce({ success: true, data: updatedM2 });
    await act(async () => {
      await result.current.handleCheckFit();
    });
    expect(result.current.matches.map((m) => m.id)).toEqual(['m2', 'm1']);
    expect(result.current.activeMatch?.score).toBe(95);
  });

  it('guards and handles delete match success, active selection updates, and errors', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: false });
    const noResume = renderHook(() => useResumeMatch());
    await waitFor(() => expect(noResume.result.current.loadingResume).toBe(false));
    expect(await noResume.result.current.handleDeleteMatch('m1')).toBe(false);

    vi.mocked(api.getLatestResume).mockResolvedValueOnce({ success: true, data: mockResume });
    vi.mocked(api.getResumeMatches).mockResolvedValueOnce({
      success: true,
      data: [makeMatch('m1'), makeMatch('m2')],
    });
    const { result } = renderHook(() => useResumeMatch());
    await waitFor(() => expect(result.current.loadingMatches).toBe(false));

    // Delete rejection returns false and sets deleteError
    vi.mocked(api.deleteResumeMatch).mockRejectedValueOnce(new Error('Delete failed'));
    let deleted = true;
    await act(async () => {
      deleted = await result.current.handleDeleteMatch('m1');
    });
    expect(deleted).toBe(false);
    expect(result.current.deleteError).toBe('Delete failed');

    // Concurrent delete guard
    let resolveDelete!: (v: unknown) => void;
    vi.mocked(api.deleteResumeMatch).mockImplementationOnce(
      () => new Promise((resolve) => { resolveDelete = resolve; }) as never
    );
    let firstDel!: Promise<boolean>;
    act(() => {
      firstDel = result.current.handleDeleteMatch('m2');
    });
    let secondDel = true;
    await act(async () => {
      secondDel = await result.current.handleDeleteMatch('m1');
    });
    expect(secondDel).toBe(false);
    await act(async () => {
      resolveDelete({ success: true });
      expect(await firstDel).toBe(true);
    });
    // Non-active m2 deleted -> activeMatch remains m1
    expect(result.current.activeMatch?.id).toBe('m1');

    // Deleting last active match sets activeMatch to null
    vi.mocked(api.deleteResumeMatch).mockResolvedValueOnce({ success: true });
    await act(async () => {
      expect(await result.current.handleDeleteMatch('m1')).toBe(true);
    });
    expect(result.current.activeMatch).toBeNull();
  });
});
