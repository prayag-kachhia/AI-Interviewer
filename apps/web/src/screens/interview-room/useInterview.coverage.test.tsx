import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInterview } from './useInterview';
import * as api from '../../lib/api';
import type { VoiceAdapterCallbacks } from '../../lib/voiceAdapter';

const mockState = vi.hoisted(() => ({
  liveInstances: [] as Array<{ callbacks: VoiceAdapterCallbacks; sendText: ReturnType<typeof vi.fn> }>,
  browserInstances: [] as Array<{ setMuted: ReturnType<typeof vi.fn> }>,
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
      callbacks.onStateChange('IDLE');
    }
  }
  return { GeminiLiveVoiceAdapter: MockGeminiLiveVoiceAdapter };
});

vi.mock('../../lib/voiceAdapter', () => {
  class MockBrowserWebSpeechVoiceAdapter {
    public readonly providerLabel = 'Browser Web Speech Audio';
    public readonly isExternalProvider = false;
    public readonly isSpeechRecognitionSupported = true;
    public speakAiQuestion = vi.fn();
    public finishCandidateTurn = vi.fn();
    public setMuted = vi.fn();
    public setPaused = vi.fn();
    public sendText = vi.fn();
    public disconnect = vi.fn();

    async connect(_sessionId: string, callbacks: VoiceAdapterCallbacks): Promise<void> {
      mockState.browserInstances.push(this);
      callbacks.onStateChange('IDLE');
    }
  }
  return { BrowserWebSpeechVoiceAdapter: MockBrowserWebSpeechVoiceAdapter };
});

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/interview/s1']}>
      <Routes>
        <Route path="/interview/:sessionId" element={<>{children}</>} />
        <Route path="/interview/:sessionId/feedback" element={<>{children}</>} />
      </Routes>
    </MemoryRouter>
  );
}

function liveSession(startedAt = new Date().toISOString(), mode = 'voice') {
  return {
    success: true,
    data: {
      id: 's1',
      userId: 'u1',
      role: 'software-engineer',
      mode,
      status: 'LIVE',
      startedAt,
      endedAt: null,
      turns: [],
    },
  } as never;
}

async function renderLiveInterview() {
  vi.mocked(api.getSession).mockResolvedValueOnce(liveSession());
  const hook = renderHook(() => useInterview(), { wrapper });
  await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));
  return { ...hook, live: mockState.liveInstances[0] };
}

describe('useInterview (coverage)', () => {
  const originalSpeech = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');

  beforeEach(() => {
    vi.clearAllMocks();
    mockState.liveInstances = [];
    mockState.browserInstances = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSpeech) {
      Object.defineProperty(window, 'speechSynthesis', originalSpeech);
    } else {
      Reflect.deleteProperty(window, 'speechSynthesis');
    }
  });

  it('shows the network error when the session cannot be reached at all', async () => {
    vi.mocked(api.getSession).mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'));
    const { result } = renderHook(() => useInterview(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notFound).toBe(false);
    expect(result.current.loadError).toBe('Network Error');
  });

  it('does not save a candidate turn that is only whitespace', async () => {
    const { result, live } = await renderLiveInterview();
    await act(async () => {
      live.callbacks.onTranscript({ speaker: 'CANDIDATE', text: '   ', isFinal: true });
    });
    expect(api.postTurn).not.toHaveBeenCalled();
    expect(result.current.turns).toEqual([]);
  });

  it('ignores interim transcripts from an unknown speaker', async () => {
    const { result, live } = await renderLiveInterview();
    await act(async () => {
      live.callbacks.onTranscript({ speaker: 'SYSTEM' as never, text: 'noise', isFinal: false });
    });
    expect(result.current.liveCandidateSpeech).toBe('');
    expect(result.current.currentAiQuestion).toBe('');
  });

  it('does nothing when asked to replay before the interviewer has asked anything', async () => {
    const speech = { cancel: vi.fn(), speak: vi.fn() };
    Object.defineProperty(window, 'speechSynthesis', { value: speech, configurable: true });
    const { result } = await renderLiveInterview();
    act(() => {
      result.current.handleReplayAiQuestion();
    });
    expect(speech.cancel).not.toHaveBeenCalled();
    expect(speech.speak).not.toHaveBeenCalled();
  });

  it('retries the automatic end with backoff and stops retrying once unmounted', async () => {
    vi.useFakeTimers();
    // 15-minute limit with half a second left.
    const startedAt = new Date(Date.now() - 15 * 60 * 1000 + 500).toISOString();
    vi.mocked(api.getSession).mockResolvedValueOnce(liveSession(startedAt));
    vi.mocked(api.endSession).mockResolvedValue({ success: false, message: 'Server busy' } as never);

    const { result, unmount } = renderHook(() => useInterview(15), { wrapper });
    // Let the session load (and its effects start the clock) before time moves on.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.status).toBe('LIVE');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(api.endSession).toHaveBeenCalledTimes(1);
    expect(result.current.endFailed).toBe(true);
    expect(result.current.error).toBe('Server busy');

    // First retry after 1 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(api.endSession).toHaveBeenCalledTimes(2);

    // The next retry (2 s) is pending; unmounting cancels it.
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(api.endSession).toHaveBeenCalledTimes(2);
  });

  it('keeps the microphone muted when live voice drops and browser speech takes over', async () => {
    const { result, live } = await renderLiveInterview();
    act(() => {
      result.current.handleToggleMute();
    });
    expect(result.current.isMuted).toBe(true);

    await act(async () => {
      live.callbacks.onError?.('Live socket closed');
    });
    await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));
    expect(mockState.browserInstances[0].setMuted).toHaveBeenCalledWith(true);
    expect(result.current.voiceWarning).toContain('Live voice unavailable (Live socket closed)');
  });

  it('ignores a next question that arrives after the interview has ended', async () => {
    vi.mocked(api.getSession).mockResolvedValueOnce(liveSession(new Date().toISOString(), 'typed'));
    vi.mocked(api.postTurn).mockResolvedValue({
      success: true,
      data: { id: 't1', sessionId: 's1', speaker: 'CANDIDATE', text: 'My answer', timestampSec: 1, turnIndex: 1, createdAt: '' },
    } as never);
    let deliverQuestion: (value: unknown) => void = () => {};
    vi.mocked(api.postNextQuestion).mockReturnValue(new Promise((resolve) => (deliverQuestion = resolve)) as never);
    vi.mocked(api.endSession).mockResolvedValue({ success: true, data: { endedAt: new Date().toISOString() } } as never);

    const { result } = renderHook(() => useInterview(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.setTypedAnswer('My answer');
    });
    let submitting: Promise<void> = Promise.resolve();
    await act(async () => {
      submitting = result.current.handleTypedSubmit();
    });
    await waitFor(() => expect(api.postNextQuestion).toHaveBeenCalled());

    await act(async () => {
      await result.current.handleEndInterview();
    });
    expect(result.current.status).toBe('ENDED');

    await act(async () => {
      deliverQuestion({
        success: true,
        data: { id: 'late', sessionId: 's1', speaker: 'AI', text: 'A late question?', timestampSec: 2, turnIndex: 2, createdAt: '' },
      });
      await submitting;
    });
    expect(result.current.currentAiQuestion).toBe('');
    expect(result.current.turns.map((t) => t.id)).not.toContain('late');
  });
});
