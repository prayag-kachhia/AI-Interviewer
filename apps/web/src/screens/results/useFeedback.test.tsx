import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Feedback } from '@interview/contracts';
import { useFeedback } from './useFeedback';
import * as api from '../../lib/api';

vi.mock('../../lib/api', () => ({
  getFeedback: vi.fn(),
}));

const pendingFeedback: Feedback = {
  sessionId: 's1',
  status: 'pending',
};

const readyFeedback: Feedback = {
  sessionId: 's1',
  status: 'ready',
  summary: 'Strong session',
  scores: [],
};

describe('useFeedback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does nothing when sessionId is undefined', () => {
    const { result } = renderHook(() => useFeedback(undefined));
    expect(result.current).toEqual({
      feedback: null,
      error: null,
      isLongWait: false,
    });
    expect(api.getFeedback).not.toHaveBeenCalled();
  });

  it('polls until status is no longer pending and triggers isLongWait after 60s', async () => {
    vi.mocked(api.getFeedback)
      .mockResolvedValueOnce(pendingFeedback)
      .mockRejectedValueOnce(new Error('Network blip'))
      .mockResolvedValue(pendingFeedback);

    const { result } = renderHook(() => useFeedback('s1'));

    // Immediate mount poll resolves pending
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.feedback).toEqual(pendingFeedback);
    expect(result.current.error).toBeNull();

    // Next 3s poll fails -> sets retry error
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(result.current.error).toBe('Unable to load feedback. Retrying…');

    // Advance past 60s while still pending -> triggers isLongWait and clears error
    await act(async () => {
      await vi.advanceTimersByTimeAsync(57_000);
    });
    expect(result.current.isLongWait).toBe(true);
    expect(result.current.error).toBeNull();

    // Next poll resolves ready -> stops polling
    vi.mocked(api.getFeedback).mockResolvedValueOnce(readyFeedback);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(result.current.feedback?.status).toBe('ready');

    // Polling stopped once ready
    const callsAfterReady = vi.mocked(api.getFeedback).mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(vi.mocked(api.getFeedback)).toHaveBeenCalledTimes(callsAfterReady);
  });

  it('restarts polling when reloadKey changes and ignores late responses after unmount', async () => {
    vi.mocked(api.getFeedback).mockResolvedValueOnce(readyFeedback);
    const { result, rerender, unmount } = renderHook(
      ({ reloadKey }: { reloadKey: number }) => useFeedback('s1', reloadKey),
      { initialProps: { reloadKey: 0 } }
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(api.getFeedback).toHaveBeenCalledTimes(1);

    let resolveLate!: (val: Feedback) => void;
    vi.mocked(api.getFeedback).mockImplementationOnce(
      () => new Promise<Feedback>((resolve) => { resolveLate = resolve; })
    );

    rerender({ reloadKey: 1 });
    expect(api.getFeedback).toHaveBeenCalledTimes(2);

    unmount();
    await act(async () => {
      resolveLate({ sessionId: 's1', status: 'failed', error: 'Boom' });
      await Promise.resolve();
    });
    expect(result.current.feedback).toEqual(readyFeedback);
  });
});
