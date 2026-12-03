import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_END_RETRY_DELAYS_MS, useInterview } from './useInterview';
import * as api from '../../lib/api';
import type { VoiceAdapterCallbacks } from '../../lib/voiceAdapter';
import type { TurnData } from '../../types';

const mockState = vi.hoisted(() => ({
  liveConnectError: null as Error | null,
  browserConnectError: null as Error | null,
  browserSpeechSupported: true,
  liveInstances: [] as Array<{
    callbacks: VoiceAdapterCallbacks;
    sendText: ReturnType<typeof vi.fn>;
    setMuted: ReturnType<typeof vi.fn>;
    setPaused: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }>,
  browserInstances: [] as Array<{
    callbacks: VoiceAdapterCallbacks;
    speakAiQuestion: ReturnType<typeof vi.fn>;
    finishCandidateTurn: ReturnType<typeof vi.fn>;
    setMuted: ReturnType<typeof vi.fn>;
    setPaused: ReturnType<typeof vi.fn>;
    sendText: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock('../../lib/api', () => ({
  getSession: vi.fn(),
  postTurn: vi.fn(),
  postNextQuestion: vi.fn(),
  endSession: vi.fn(),
}));

vi.mock('../../lib/geminiLiveAdapter', () => {
  class MockGeminiLiveVoiceAdapter {
    public readonly providerLabel = 'Google Gemini Live';
    public readonly isExternalProvider = true;
    public readonly isSpeechRecognitionSupported = true;
    public callbacks!: VoiceAdapterCallbacks;
    public sendText = vi.fn();
    public setMuted = vi.fn();
    public setPaused = vi.fn();
    public disconnect = vi.fn();

    async connect(_sessionId: string, callbacks: VoiceAdapterCallbacks): Promise<void> {
      this.callbacks = callbacks;
      mockState.liveInstances.push(this);
      if (mockState.liveConnectError) {
        throw mockState.liveConnectError;
      }
      callbacks.onStateChange('IDLE');
    }
  }
  return { GeminiLiveVoiceAdapter: MockGeminiLiveVoiceAdapter };
});

vi.mock('../../lib/voiceAdapter', () => {
  class MockBrowserWebSpeechVoiceAdapter {
    public readonly providerLabel = 'Browser Web Speech Audio';
    public readonly isExternalProvider = false;
    public readonly isSpeechRecognitionSupported = mockState.browserSpeechSupported;
    public callbacks!: VoiceAdapterCallbacks;
    public speakAiQuestion = vi.fn(async () => {
      this.callbacks.onStateChange('LISTENING');
    });
    public finishCandidateTurn = vi.fn();
    public setMuted = vi.fn();
    public setPaused = vi.fn();
    public sendText = vi.fn();
    public disconnect = vi.fn();

    async connect(_sessionId: string, callbacks: VoiceAdapterCallbacks): Promise<void> {
      this.callbacks = callbacks;
      mockState.browserInstances.push(this);
      if (mockState.browserConnectError) {
        throw mockState.browserConnectError;
      }
      callbacks.onStateChange('IDLE');
    }
  }
  return { BrowserWebSpeechVoiceAdapter: MockBrowserWebSpeechVoiceAdapter };
});

function makeTurn(overrides: Partial<TurnData> = {}): TurnData {
  return {
    id: 'turn-1',
    sessionId: 's1',
    speaker: 'AI',
    text: 'Tell me about your architecture.',
    timestampSec: 1,
    turnIndex: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeWrapper(path = '/interview/s1') {
  return ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/interview/:sessionId" element={<>{children}</>} />
        <Route path="/interview/:sessionId/feedback" element={<>{children}</>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('useInterview uncovered branch coverage', () => {
  const origVisibilityDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  const origSpeechDesc = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');

  beforeEach(() => {
    vi.clearAllMocks();
    mockState.liveConnectError = null;
    mockState.browserConnectError = null;
    mockState.browserSpeechSupported = true;
    mockState.liveInstances = [];
    mockState.browserInstances = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (origVisibilityDesc) {
      Object.defineProperty(document, 'visibilityState', origVisibilityDesc);
    }
    if (origSpeechDesc) {
      Object.defineProperty(window, 'speechSynthesis', origSpeechDesc);
    } else {
      Reflect.deleteProperty(window, 'speechSynthesis');
    }
  });

  it('handles Axios 404, non-success getSession responses, custom role label, and retryLoadSession', async () => {
    const err404 = new AxiosError('Not Found', undefined, undefined, undefined, {
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config: {} as never,
      data: { message: 'Missing session' },
    });
    vi.mocked(api.getSession).mockRejectedValueOnce(err404);

    const hook1 = renderHook(() => useInterview(), { wrapper: makeWrapper() });
    await waitFor(() => expect(hook1.result.current.loading).toBe(false));
    expect(hook1.result.current.notFound).toBe(true);

    // Non-success getSession -> loadError, then retryLoadSession recovers with custom role slug
    vi.mocked(api.getSession).mockResolvedValueOnce({
      success: false,
      message: 'Session unavailable',
    } as never);
    const hook2 = renderHook(() => useInterview(), { wrapper: makeWrapper() });
    await waitFor(() => expect(hook2.result.current.loading).toBe(false));
    expect(hook2.result.current.loadError).toBe('Session unavailable');

    vi.mocked(api.getSession).mockResolvedValueOnce({
      success: true,
      data: {
        id: 's1',
        userId: 'u1',
        role: 'ml-platform-engineer',
        mode: 'typed',
        status: 'ENDED',
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
        turns: [makeTurn()],
      },
    } as never);
    act(() => {
      hook2.result.current.retryLoadSession();
    });
    await waitFor(() => {
      expect(hook2.result.current.loading).toBe(false);
      expect(hook2.result.current.roleLabel).toBe('ml platform engineer');
    });
    expect(hook2.result.current.loadError).toBe('');
    expect(hook2.result.current.interviewComplete).toBe(true);

    // Axios error with message + unknown thrown value in getErrorMessage
    const axiosErr = new AxiosError('Bad Gateway', undefined, undefined, undefined, {
      status: 502,
      statusText: 'Bad Gateway',
      headers: {},
      config: {} as never,
      data: { message: 'Upstream down' },
    });
    vi.mocked(api.getSession).mockRejectedValueOnce(axiosErr);
    const hook3 = renderHook(() => useInterview(), { wrapper: makeWrapper() });
    await waitFor(() => expect(hook3.result.current.loading).toBe(false));
    expect(hook3.result.current.loadError).toBe('Upstream down');

    vi.mocked(api.getSession).mockRejectedValueOnce('raw string failure');
    const hook4 = renderHook(() => useInterview(), { wrapper: makeWrapper() });
    await waitFor(() => expect(hook4.result.current.loading).toBe(false));
    expect(hook4.result.current.loadError).toBe('Could not load your interview session. Please try again.');
  });

  it('handles typed mode errors, postTurn/postNextQuestion failures, and duplicate turn deduplication', async () => {
    vi.mocked(api.getSession).mockResolvedValueOnce({
      success: true,
      data: {
        id: 's1',
        userId: 'u1',
        role: 'software-engineer',
        mode: 'typed',
        status: 'LIVE',
        startedAt: new Date().toISOString(),
        endedAt: null,
        turns: [],
      },
    } as never);

    const firstTurn = makeTurn({ id: 't-open', text: 'Opening question?' });
    vi.mocked(api.postNextQuestion).mockResolvedValueOnce({ success: true, data: firstTurn } as never);

    const { result } = renderHook(() => useInterview(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.currentAiQuestion).toBe('Opening question?'));

    // Empty typed submit does nothing
    await act(async () => {
      await result.current.handleTypedSubmit();
    });
    expect(api.postTurn).not.toHaveBeenCalled();

    // postTurn returns success: false -> preserves typedAnswer and sets error
    act(() => {
      result.current.setTypedAnswer('My typed answer');
    });
    vi.mocked(api.postTurn).mockResolvedValueOnce({ success: false, message: 'Turn rejected' } as never);
    await act(async () => {
      await result.current.handleTypedSubmit();
    });
    expect(result.current.error).toBe('Turn rejected');
    expect(result.current.typedAnswer).toBe('My typed answer');

    // postTurn rejects -> sets error and keeps typedAnswer
    vi.mocked(api.postTurn).mockRejectedValueOnce(new Error('Network write error'));
    await act(async () => {
      await result.current.handleTypedSubmit();
    });
    expect(result.current.error).toBe('Network write error');

    // postTurn succeeds, then postNextQuestion returns success: false -> sets error and accessibility fallback
    vi.mocked(api.postTurn).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 't-cand', speaker: 'CANDIDATE', text: 'My typed answer', turnIndex: 2 }),
    } as never);
    vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
      success: false,
      message: 'No follow-up generated',
    } as never);
    await act(async () => {
      await result.current.handleTypedSubmit();
    });
    expect(result.current.typedAnswer).toBe('');
    expect(result.current.error).toBe('No follow-up generated');
    expect(result.current.showAccessibilityFallback).toBe(true);

    // postNextQuestion rejects -> sets error and fallback
    act(() => {
      result.current.setTypedAnswer('Second answer');
    });
    vi.mocked(api.postTurn).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 't-cand-2', speaker: 'CANDIDATE', text: 'Second answer', turnIndex: 3 }),
    } as never);
    vi.mocked(api.postNextQuestion).mockRejectedValueOnce(new Error('Gemini failed'));
    await act(async () => {
      await result.current.handleTypedSubmit();
    });
    expect(result.current.error).toBe('Gemini failed');

    // Duplicate AI turn id is deduplicated in turns list
    act(() => {
      result.current.setTypedAnswer('Third answer');
    });
    vi.mocked(api.postTurn).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 't-cand-3', speaker: 'CANDIDATE', text: 'Third answer', turnIndex: 4 }),
    } as never);
    vi.mocked(api.postNextQuestion).mockResolvedValueOnce({ success: true, data: firstTurn } as never);
    await act(async () => {
      await result.current.handleTypedSubmit();
    });
    expect(result.current.turns.filter((t) => t.id === 't-open')).toHaveLength(1);
  });

  it('covers Live fallback to BrowserWebSpeech, muted/paused propagation, audioLevel, finishSpeaking, replay, and fallback submits', async () => {
    mockState.liveConnectError = new Error('Live socket failed');
    mockState.browserSpeechSupported = false;
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });

    const synthUtterances: Array<{ onend?: (() => void) | null; onerror?: (() => void) | null }> = [];
    class MockUtterance {
      text: string;
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
        synthUtterances.push(this);
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    Object.defineProperty(window, 'speechSynthesis', {
      value: { cancel: vi.fn(), speak: vi.fn() },
      configurable: true,
    });

    vi.mocked(api.getSession).mockResolvedValueOnce({
      success: true,
      data: {
        id: 's1',
        userId: 'u1',
        role: 'software-engineer',
        mode: 'voice',
        status: 'LIVE',
        startedAt: new Date().toISOString(),
        endedAt: null,
        turns: [makeTurn({ id: 't-init', speaker: 'AI', text: 'First question?' })],
      },
    } as never);

    const { result } = renderHook(() => useInterview(), { wrapper: makeWrapper() });
    await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));
    const browser = mockState.browserInstances[0];

    expect(result.current.showAccessibilityFallback).toBe(true);
    expect(browser.setPaused).toHaveBeenCalledWith(true);

    // Partial candidate transcript + handleFinishSpeaking
    act(() => {
      browser.callbacks.onTranscript({ speaker: 'CANDIDATE', text: 'Working on it', isFinal: false });
      browser.callbacks.onAudioLevel?.(0.5);
    });
    expect(result.current.liveCandidateSpeech).toBe('Working on it');
    expect(result.current.audioLevel).toBe(0.5);

    act(() => {
      result.current.handleFinishSpeaking();
    });
    expect(browser.finishCandidateTurn).toHaveBeenCalledTimes(1);

    // Fallback spoken submit in BrowserWebSpeech mode persists turn and requests next question
    act(() => {
      result.current.setFallbackSpeechInput('Fallback spoken answer');
    });
    vi.mocked(api.postTurn).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 't-fb', speaker: 'CANDIDATE', text: 'Fallback spoken answer', turnIndex: 2 }),
    } as never);
    vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 't-next', speaker: 'AI', text: 'Follow up?', turnIndex: 3 }),
    } as never);
    await act(async () => {
      await result.current.handleFallbackSpokenSubmit({ preventDefault() {} } as React.FormEvent);
    });
    expect(api.postNextQuestion).toHaveBeenCalled();

    // Replay AI question updates voice state to AI_SPEAKING and back to LISTENING / IDLE when muted
    act(() => {
      result.current.handleReplayAiQuestion();
    });
    expect(result.current.isAiSpeaking).toBe(true);
    act(() => {
      synthUtterances[0]?.onend?.();
    });
    expect(result.current.isAiSpeaking).toBe(false);

    // Fallback adapter ERROR state & onError callback
    act(() => {
      browser.callbacks.onStateChange('ERROR');
      browser.callbacks.onError?.('Speech recognition denied');
    });
    expect(result.current.connectionFailed).toBe(true);
    expect(result.current.connectionError).toBe('Speech recognition denied');

    // Also test browser fallback connect failure path
    mockState.browserConnectError = new Error('Mic hardware error');
    act(() => {
      result.current.retryVoiceConnection();
    });
    await waitFor(() => expect(result.current.connectionError).toBe('Mic hardware error'));
  });

  it('covers Live audioLevel threshold, external fallback submit, hidden-tab on connect, and auto-end backoff cleanup', async () => {
    vi.useFakeTimers();
    const now = Date.now();
    // 14m59s elapsed -> triggers 0s remaining within 1s
    const startedAt = new Date(now - 14 * 60 * 1000 - 59_500).toISOString();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });

    vi.mocked(api.getSession).mockResolvedValueOnce({
      success: true,
      data: {
        id: 's1',
        userId: 'u1',
        role: 'software-engineer',
        mode: 'voice',
        status: 'LIVE',
        startedAt,
        endedAt: null,
        turns: [],
      },
    } as never);

    const { result, unmount } = renderHook(() => useInterview(15), { wrapper: makeWrapper() });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const live = mockState.liveInstances[0];
    expect(live).toBeDefined();
    expect(live.setPaused).toHaveBeenCalledWith(true);

    // Visible tab + audio level above threshold + external fallback speech submit
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      live.callbacks.onStateChange('LISTENING');
      live.callbacks.onAudioLevel?.(0.25);
      result.current.setFallbackSpeechInput('Typed via live fallback');
    });
    await act(async () => {
      await result.current.handleFallbackSpokenSubmit({ preventDefault() {} } as React.FormEvent);
    });
    expect(live.sendText).toHaveBeenCalledWith('Typed via live fallback');

    // Advance timer so remainingSeconds hits 0 and auto-end attempts fail with backoff
    vi.mocked(api.endSession).mockResolvedValue({ success: false, message: 'Server busy' } as never);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(result.current.endFailed).toBe(true);
    expect(result.current.error).toBe('Server busy');

    // retryEnding calls handleEndInterview again; if endSession rejects, captures error
    vi.mocked(api.endSession).mockRejectedValueOnce(new Error('End failed'));
    act(() => {
      result.current.retryEnding();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.endFailed).toBe(true);
    expect(result.current.error).toBe('End failed');

    // Advance past first auto-end retry delay then unmount while retry timer is pending
    expect(AUTO_END_RETRY_DELAYS_MS).toEqual([1000, 2000, 4000]);
    unmount();
  });
});
