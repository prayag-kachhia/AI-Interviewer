import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { InterviewRoom } from './InterviewRoom';
import { InterviewCountdown } from './InterviewCountdown';
import { DEFAULT_TIME_LIMIT_MIN } from './useInterview';
import * as api from '../../lib/api';
import type { VoiceAdapterCallbacks } from '../../lib/voiceAdapter';
import type { TurnData } from '../../types';

const mockState = vi.hoisted(() => ({
  liveInstances: [] as Array<{
    sessionId: string;
    callbacks: VoiceAdapterCallbacks;
    sendText: ReturnType<typeof vi.fn>;
    setMuted: ReturnType<typeof vi.fn>;
    setPaused: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }>,
  browserInstances: [] as Array<{
    sessionId: string;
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
    public sessionId = '';
    public sendText = vi.fn();
    public setMuted = vi.fn();
    public setPaused = vi.fn();
    public disconnect = vi.fn();

    async connect(sessionId: string, callbacks: VoiceAdapterCallbacks): Promise<void> {
      this.sessionId = sessionId;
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
    public callbacks!: VoiceAdapterCallbacks;
    public sessionId = '';
    public speakAiQuestion = vi.fn(async () => {
      this.callbacks.onStateChange('LISTENING');
    });
    public finishCandidateTurn = vi.fn();
    public setMuted = vi.fn();
    public setPaused = vi.fn();
    public sendText = vi.fn();
    public disconnect = vi.fn();

    async connect(sessionId: string, callbacks: VoiceAdapterCallbacks): Promise<void> {
      this.sessionId = sessionId;
      this.callbacks = callbacks;
      mockState.browserInstances.push(this);
      callbacks.onStateChange('IDLE');
    }
  }

  return { BrowserWebSpeechVoiceAdapter: MockBrowserWebSpeechVoiceAdapter };
});

function makeSession(startedAt = new Date().toISOString()) {
  return {
    success: true,
    data: {
      id: 'sess-123',
      userId: 'usr-1',
      role: 'software-engineer',
      status: 'LIVE' as const,
      startedAt,
      endedAt: null,
      turns: [],
    },
  };
}

function makeTurn(overrides: Partial<TurnData> = {}): TurnData {
  return {
    id: 'turn-1',
    sessionId: 's1',
    speaker: 'AI',
    text: 'Default AI question?',
    timestampSec: 1.5,
    turnIndex: 1,
    createdAt: '2026-11-11T05:00:00.000Z',
    ...overrides,
  };
}

function renderRoom(sessionId = 's1') {
  return render(
    <MemoryRouter initialEntries={[`/interview/${sessionId}`]}>
      <Routes>
        <Route path="/interview/:sessionId" element={<InterviewRoom />} />
        <Route path="/interview/:sessionId/feedback" element={<p>Feedback page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  mockState.liveInstances.length = 0;
  mockState.browserInstances.length = 0;
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.clearAllMocks();
});

test.each([
  { elapsed: 0, clock: '15:00', label: 'Time Remaining', pct: '0', variant: 'primary' },
  { elapsed: 750, clock: '02:30', label: 'Wrapping Up Soon', pct: '83', variant: 'warning' },
  { elapsed: 860, clock: '00:40', label: 'Final Minute — Concluding', pct: '96', variant: 'danger' },
  { elapsed: 900, clock: '00:00', label: 'Time Limit Reached', pct: '100', variant: 'danger' },
])('renders countdown at $elapsed s as $clock ($variant)', ({ elapsed, clock, label, pct, variant }) => {
  render(<InterviewCountdown elapsed={elapsed} timeLimitMin={DEFAULT_TIME_LIMIT_MIN} />);

  const timer = screen.getByRole('timer');
  expect(timer).toHaveTextContent(clock);
  expect(timer).not.toHaveAttribute('aria-live');
  expect(screen.getByText(label)).toBeInTheDocument();

  const bar = screen.getByRole('progressbar');
  expect(bar).toHaveAttribute('aria-valuenow', pct);
  expect(bar.querySelector('.interview-progress-fill')).toHaveClass(variant);
});

test('End Interview opens native dialog confirmation and cancels cleanly', async () => {
  vi.mocked(api.getSession).mockResolvedValueOnce(makeSession());
  renderRoom('sess-123');

  fireEvent.click(await screen.findByRole('button', { name: 'End Interview' }));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toBeInTheDocument();
  expect(api.endSession).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Continue Interview' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'End Interview' }));
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.endSession).not.toHaveBeenCalled();
});

test('the transcript keeps its newest line in view without scrolling the page', async () => {
  const scrollIntoView = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
  const session = makeSession();
  vi.mocked(api.getSession).mockResolvedValueOnce({
    ...session,
    data: { ...session.data, turns: [makeTurn({ text: 'First question?' })] },
  });
  renderRoom('sess-123');

  await screen.findAllByText('First question?');
  // scrollIntoView scrolls every scrollable ancestor, the page included.
  expect(scrollIntoView).not.toHaveBeenCalled();
});

test('confirming closes dialog immediately so error banner is visible when ending fails', async () => {
  vi.mocked(api.getSession).mockResolvedValueOnce(makeSession());
  vi.mocked(api.endSession).mockRejectedValueOnce({
    response: { data: { message: 'Could not reach server' } },
  });
  renderRoom('sess-123');

  fireEvent.click(await screen.findByRole('button', { name: 'End Interview' }));
  fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/ }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach server');
  expect(screen.getByRole('button', { name: 'Retry ending' })).toBeInTheDocument();
});

test('shows Retry ending when /end fails and preserves selected endReason on retry (FX-10)', async () => {
  const session = makeSession();
  vi.mocked(api.getSession).mockResolvedValueOnce(session);
  vi.mocked(api.endSession)
    .mockRejectedValueOnce({
      response: { data: { message: 'Temporary server error' } },
    })
    .mockResolvedValueOnce({
      success: true,
      data: {
        ...session.data,
        status: 'ENDED',
        endedAt: new Date().toISOString(),
        endReason: 'need_to_stop',
      },
    });
  renderRoom('sess-123');

  fireEvent.click(await screen.findByRole('button', { name: 'End Interview' }));
  fireEvent.click(screen.getByLabelText('Need to stop'));
  fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Temporary server error');
  const retryBtn = screen.getByRole('button', { name: 'Retry ending' });
  fireEvent.click(retryBtn);

  await waitFor(() => {
    expect(api.endSession).toHaveBeenCalledTimes(2);
    expect(api.endSession).toHaveBeenNthCalledWith(2, 'sess-123', 'need_to_stop');
    expect(screen.getByText('Feedback page')).toBeInTheDocument();
  });
});

test('confirming ends interview and navigates to feedback on success', async () => {
  const session = makeSession();
  vi.mocked(api.getSession).mockResolvedValueOnce(session);
  vi.mocked(api.endSession).mockResolvedValueOnce({
    success: true,
    data: { ...session.data, status: 'ENDED', endedAt: new Date().toISOString() },
  });
  renderRoom('sess-123');

  fireEvent.click(await screen.findByRole('button', { name: 'End Interview' }));
  fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/ }));

  await waitFor(() => {
    expect(api.endSession).toHaveBeenCalledWith('sess-123');
    expect(screen.getByText('Feedback page')).toBeInTheDocument();
  });
});

test('dialog offers early end reasons and submits selected reason (K-10, FR-19)', async () => {
  const session = makeSession();
  vi.mocked(api.getSession).mockResolvedValueOnce(session);
  vi.mocked(api.endSession).mockResolvedValueOnce({
    success: true,
    data: {
      ...session.data,
      status: 'ENDED',
      endedAt: new Date().toISOString(),
      endReason: 'technical_problem',
    },
  });
  renderRoom('sess-123');

  fireEvent.click(await screen.findByRole('button', { name: 'End Interview' }));
  expect(screen.getByText('Technical problem')).toBeInTheDocument();
  expect(screen.getByText('Finished early')).toBeInTheDocument();
  expect(screen.getByText('Need to stop')).toBeInTheDocument();
  expect(screen.getByText('Other')).toBeInTheDocument();
  expect(screen.getByText(/Decline to give a reason/)).toBeInTheDocument();

  // Select "Technical problem"
  fireEvent.click(screen.getByLabelText('Technical problem'));
  fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/ }));

  await waitFor(() => {
    expect(api.endSession).toHaveBeenCalledWith('sess-123', 'technical_problem');
    expect(screen.getByText('Feedback page')).toBeInTheDocument();
  });
});

test('auto-ends interview once when countdown reaches zero', async () => {
  const expired = new Date(Date.now() - (DEFAULT_TIME_LIMIT_MIN * 60 + 5) * 1000).toISOString();
  const session = makeSession(expired);
  vi.mocked(api.getSession).mockResolvedValueOnce(session);
  vi.mocked(api.endSession).mockResolvedValueOnce({
    success: true,
    data: { ...session.data, status: 'ENDED', endedAt: new Date().toISOString() },
  });
  renderRoom('sess-123');

  await waitFor(() => {
    expect(api.endSession).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Feedback page')).toBeInTheDocument();
  });
});

test('retries auto-end with short backoff when /end fails and shows Retry ending meanwhile (FX-10)', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const expired = new Date(Date.now() - (DEFAULT_TIME_LIMIT_MIN * 60 + 5) * 1000).toISOString();
    const session = makeSession(expired);
    vi.mocked(api.getSession).mockResolvedValueOnce(session);
    vi.mocked(api.endSession)
      .mockRejectedValueOnce(new Error('Network glitch'))
      .mockResolvedValueOnce({
        success: true,
        data: { ...session.data, status: 'ENDED', endedAt: new Date().toISOString() },
      });

    renderRoom('sess-123');

    expect(await screen.findByRole('button', { name: 'Retry ending' })).toBeInTheDocument();
    expect(api.endSession).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    await waitFor(() => {
      expect(api.endSession).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Feedback page')).toBeInTheDocument();
    });
  } finally {
    vi.useRealTimers();
  }
});

test('shows "not found" only when loading session returns 404 (FX-10)', async () => {
  vi.mocked(api.getSession).mockRejectedValueOnce({
    response: { status: 404, data: { message: 'Resource not found' } },
  });

  renderRoom('sess-404');

  expect(await screen.findByText('Interview session not found or inaccessible.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

test('shows retryable error instead of "not found" on network/server failure when loading session (FX-10)', async () => {
  const session = makeSession();
  vi.mocked(api.getSession)
    .mockRejectedValueOnce(new Error('Network Error'))
    .mockResolvedValueOnce(session);

  renderRoom('sess-123');

  expect(await screen.findByRole('alert')).toHaveTextContent('Network Error');
  expect(screen.queryByText('Interview session not found or inaccessible.')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

  await waitFor(() => {
    expect(api.getSession).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'End Interview' })).toBeInTheDocument();
  });
});

describe('InterviewRoom voice transport wiring (VI-8, #141)', () => {
  beforeEach(() => {
    mockState.liveInstances.length = 0;
    mockState.browserInstances.length = 0;
    Element.prototype.scrollIntoView = vi.fn();

    vi.mocked(api.getSession).mockResolvedValue({
      success: true,
      data: {
        id: 's1',
        userId: 'user-1',
        role: 'software-engineer',
        status: 'LIVE',
        startedAt: new Date().toISOString(),
        endedAt: null,
        turns: [],
      },
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it('connects to GeminiLiveVoiceAdapter first and initiates the opening prompt on LISTENING', async () => {
    renderRoom();

    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));
    expect(mockState.browserInstances).toHaveLength(0);

    const live = mockState.liveInstances[0];
    act(() => {
      live.callbacks.onStateChange('LISTENING');
    });

    expect(live.sendText).toHaveBeenCalledTimes(1);
    expect(api.postNextQuestion).not.toHaveBeenCalled();

    act(() => {
      live.callbacks.onTranscript({ speaker: 'AI', text: 'Hello! ', isFinal: false });
      live.callbacks.onTranscript({ speaker: 'AI', text: 'Hello! Walk me through your API.', isFinal: false });
    });

    expect(screen.getByText(/"Hello! Walk me through your API\."/)).toBeInTheDocument();
  });

  it('saves finished Gemini Live turns sequentially without parallel postTurn calls or /next-question', async () => {
    let resolveFirst!: (val: Awaited<ReturnType<typeof api.postTurn>>) => void;
    const firstTurnPromise = new Promise<Awaited<ReturnType<typeof api.postTurn>>>((resolve) => {
      resolveFirst = resolve;
    });

    vi.mocked(api.postTurn)
      .mockReturnValueOnce(firstTurnPromise)
      .mockResolvedValueOnce({
        success: true,
        data: makeTurn({ id: 'cand-1', speaker: 'CANDIDATE', turnIndex: 2, text: 'Answer 1.' }),
      })
      .mockResolvedValueOnce({
        success: true,
        data: makeTurn({ id: 'ai-2', speaker: 'AI', turnIndex: 3, text: 'Question 2?' }),
      });

    renderRoom();
    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));
    const live = mockState.liveInstances[0];

    act(() => {
      live.callbacks.onTranscript({ speaker: 'AI', text: 'Question 1?', isFinal: true });
      live.callbacks.onTranscript({ speaker: 'CANDIDATE', text: 'Answer 1.', isFinal: true });
      live.callbacks.onTranscript({ speaker: 'AI', text: 'Question 2?', isFinal: true });
    });

    // Only the first postTurn should be in-flight before it settles.
    await waitFor(() => {
      expect(api.postTurn).toHaveBeenCalledTimes(1);
      expect(api.postTurn).toHaveBeenCalledWith('s1', 'AI', 'Question 1?');
    });

    await act(async () => {
      resolveFirst({
        success: true,
        data: makeTurn({ id: 'ai-1', speaker: 'AI', turnIndex: 1, text: 'Question 1?' }),
      });
    });

    await waitFor(() => expect(api.postTurn).toHaveBeenCalledTimes(3));
    expect(vi.mocked(api.postTurn).mock.calls).toEqual([
      ['s1', 'AI', 'Question 1?'],
      ['s1', 'CANDIDATE', 'Answer 1.'],
      ['s1', 'AI', 'Question 2?'],
    ]);
    expect(api.postNextQuestion).not.toHaveBeenCalled();
    expect(screen.getByText('Recorded Session Transcript')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('waits for flushed Live turns to finish posting before calling endSession', async () => {
    let resolveTurn!: (val: Awaited<ReturnType<typeof api.postTurn>>) => void;
    vi.mocked(api.postTurn).mockReturnValueOnce(
      new Promise<Awaited<ReturnType<typeof api.postTurn>>>((resolve) => {
        resolveTurn = resolve;
      })
    );
    vi.mocked(api.endSession).mockResolvedValueOnce({
      success: true,
      data: {
        id: 's1',
        userId: 'user-1',
        role: 'software-engineer',
        status: 'ENDED',
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
      },
    });

    renderRoom();
    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));
    const live = mockState.liveInstances[0];

    // Simulate disconnect() flushing a buffered final candidate turn during End Interview.
    live.disconnect.mockImplementation(() => {
      live.callbacks.onTranscript({ speaker: 'CANDIDATE', text: 'Final closing answer.', isFinal: true });
    });

    fireEvent.click(screen.getByRole('button', { name: /end interview/i }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/i }));

    await waitFor(() =>
      expect(api.postTurn).toHaveBeenCalledWith('s1', 'CANDIDATE', 'Final closing answer.')
    );
    expect(api.endSession).not.toHaveBeenCalled();

    await act(async () => {
      resolveTurn({
        success: true,
        data: makeTurn({
          id: 'cand-final',
          speaker: 'CANDIDATE',
          turnIndex: 1,
          text: 'Final closing answer.',
        }),
      });
    });

    await waitFor(() => expect(api.endSession).toHaveBeenCalledWith('s1'));
  });

  it('automatically falls back to BrowserWebSpeechVoiceAdapter and POST /next-question when Live fails', async () => {
    vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 'ai-1', text: 'Tell me about your Redis caching layer.' }),
    });

    renderRoom();
    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

    const live = mockState.liveInstances[0];
    await act(async () => {
      live.callbacks.onError?.('Token network error');
    });

    expect(live.disconnect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));

    const browser = mockState.browserInstances[0];
    expect(screen.getByText(/switched to browser speech fallback/i)).toBeInTheDocument();
    await waitFor(() => expect(api.postNextQuestion).toHaveBeenCalledWith('s1', expect.any(Number)));
    expect(api.postNextQuestion).toHaveBeenCalledTimes(1);
    expect(browser.speakAiQuestion).toHaveBeenCalledWith('Tell me about your Redis caching layer.');
    expect(api.postTurn).not.toHaveBeenCalledWith('s1', 'AI', expect.any(String));
    expect(screen.getByText(/"Tell me about your Redis caching layer\."/)).toBeInTheDocument();
  });

  it('saves candidate turn before requesting the next question in fallback mode', async () => {
    const callOrder: string[] = [];

    vi.mocked(api.postNextQuestion)
      .mockImplementationOnce(async () => {
        callOrder.push('next-question-1');
        return { success: true, data: makeTurn({ id: 'ai-1', text: 'Opening question?' }) };
      })
      .mockImplementationOnce(async () => {
        callOrder.push('next-question-2');
        return { success: true, data: makeTurn({ id: 'ai-2', turnIndex: 3, text: 'Follow-up on TTL?' }) };
      });

    vi.mocked(api.postTurn).mockImplementationOnce(async (_sid, speaker, text) => {
      callOrder.push(`postTurn-${speaker}`);
      return {
        success: true,
        data: makeTurn({ id: 'cand-1', speaker: 'CANDIDATE', turnIndex: 2, text }),
      };
    });

    renderRoom();
    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

    await act(async () => {
      mockState.liveInstances[0].callbacks.onError?.('WebSocket dropped');
    });

    await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));
    const browser = mockState.browserInstances[0];

    await act(async () => {
      browser.callbacks.onTranscript({
        speaker: 'CANDIDATE',
        text: 'We used write-through caching in Redis.',
        isFinal: true,
      });
    });

    await waitFor(() => expect(browser.speakAiQuestion).toHaveBeenCalledWith('Follow-up on TTL?'));
    expect(callOrder).toEqual(['next-question-1', 'postTurn-CANDIDATE', 'next-question-2']);
  });

  it('speaks an existing unanswered AI turn on fallback resume without generating a duplicate question', async () => {
    vi.mocked(api.getSession).mockResolvedValueOnce({
      success: true,
      data: {
        id: 's1',
        userId: 'user-1',
        role: 'software-engineer',
        status: 'LIVE',
        startedAt: new Date().toISOString(),
        endedAt: null,
        turns: [makeTurn({ id: 'ai-existing', text: 'Existing AI prompt from before reload?' })],
      },
    });

    renderRoom();
    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

    await act(async () => {
      mockState.liveInstances[0].callbacks.onError?.('Live unavailable');
    });

    await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));
    const browser = mockState.browserInstances[0];

    await waitFor(() =>
      expect(browser.speakAiQuestion).toHaveBeenCalledWith('Existing AI prompt from before reload?')
    );
    expect(api.postNextQuestion).not.toHaveBeenCalled();
  });

  it('disconnects the active fallback adapter on unmount after switching from Live', async () => {
    vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
      success: true,
      data: makeTurn({ id: 'ai-1', text: 'Question 1?' }),
    });

    const { unmount } = renderRoom();
    await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

    await act(async () => {
      mockState.liveInstances[0].callbacks.onError?.('Token unavailable');
    });

    await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));
    const browser = mockState.browserInstances[0];

    unmount();
    expect(browser.disconnect).toHaveBeenCalledTimes(1);
  });

  describe('thinking-silence prompts (VI-6, #145)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('sends one thinking prompt after 9 s of quiet following an AI question and does not repeat after encouragement', async () => {
      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      vi.useFakeTimers();
      const live = mockState.liveInstances[0];

      // Opening LISTENING sends the intro cue only; no thinking prompt before AI asks Q1.
      act(() => {
        live.callbacks.onStateChange('LISTENING');
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      // AI finishes asking Q1 and waits for the candidate.
      act(() => {
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'Explain Redis eviction policies.', isFinal: false });
        live.callbacks.onStateChange('LISTENING');
      });

      // Ambient room/fan noise below speech threshold (0.12) must not delay the 9 s countdown.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      act(() => {
        live.callbacks.onAudioLevel?.(0.08);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5999);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(live.sendText).toHaveBeenCalledTimes(2);
      expect(live.sendText).toHaveBeenLastCalledWith(
        '[the candidate is thinking; offer brief encouragement]'
      );

      // Encouragement reply from AI without candidate speech must not re-arm another prompt on Q1.
      act(() => {
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'Take your time.', isFinal: false });
        live.callbacks.onStateChange('LISTENING');
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(2);
    });

    it('resets the countdown when mic audio rises above threshold and re-arms on the next question', async () => {
      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      vi.useFakeTimers();
      const live = mockState.liveInstances[0];

      act(() => {
        live.callbacks.onStateChange('LISTENING');
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'Question 1?', isFinal: false });
        live.callbacks.onStateChange('LISTENING');
      });

      // Loud audio above threshold resets the 9 s timer.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      act(() => {
        live.callbacks.onAudioLevel?.(0.15);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(2);

      // Candidate answers, then AI asks Q2 — silent pause on Q2 triggers one fresh prompt.
      act(() => {
        live.callbacks.onTranscript({ speaker: 'CANDIDATE', text: 'LRU evicts least recently used keys.', isFinal: false });
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'Question 2?', isFinal: false });
        live.callbacks.onStateChange('LISTENING');
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(3);
      expect(live.sendText).toHaveBeenLastCalledWith(
        '[the candidate is thinking; offer brief encouragement]'
      );
    });

    it('does not prompt while muted or after switching to browser speech fallback', async () => {
      vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
        success: true,
        data: makeTurn({ id: 'ai-1', text: 'Fallback question?' }),
      });

      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      vi.useFakeTimers();
      const live = mockState.liveInstances[0];

      act(() => {
        live.callbacks.onStateChange('LISTENING');
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'Live Q1?', isFinal: false });
        live.callbacks.onStateChange('LISTENING');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Mute Mic' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(12000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      // Unmuting resumes the 9 s silence countdown, then fallback disables it.
      fireEvent.click(screen.getByRole('button', { name: 'Unmute Mic' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8999);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      // Switching to browser fallback clears any Live timer and never calls fallback.sendText.
      await act(async () => {
        live.callbacks.onError?.('Network failure');
      });
      expect(mockState.browserInstances).toHaveLength(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);
      expect(mockState.browserInstances[0].sendText).not.toHaveBeenCalled();
    });

    it('waits until AI playback drains before starting the 9 s timer and cancels if candidate speaks within 9 s (Issue #296)', async () => {
      vi.mocked(api.postTurn).mockResolvedValue({
        success: true,
        data: makeTurn({ id: 'turn-saved', speaker: 'AI', text: 'Long system design question?' }),
      });

      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      vi.useFakeTimers();
      const live = mockState.liveInstances[0];

      // Initial setupComplete -> sends opening prompt (call #1).
      act(() => {
        live.callbacks.onStateChange('LISTENING');
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      // AI starts speaking and flushes final transcript on turnComplete while audio is still queued (stays AI_SPEAKING).
      await act(async () => {
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({
          speaker: 'AI',
          text: 'Long system design question?',
          isFinal: true,
        });
      });

      // Even if 12 s pass while audio is still draining, no thinking cue may fire.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(12000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      // Playback drains -> adapter transitions to LISTENING, starting the 9 s timer.
      act(() => {
        live.callbacks.onStateChange('LISTENING');
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8999);
      });
      expect(live.sendText).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(live.sendText).toHaveBeenCalledTimes(2);
      expect(live.sendText).toHaveBeenLastCalledWith(
        '[the candidate is thinking; offer brief encouragement]'
      );

      // Next turn: candidate answers, AI asks Q2, playback drains, and candidate speaks within 9 s -> no cue.
      await act(async () => {
        live.callbacks.onTranscript({ speaker: 'CANDIDATE', text: 'I would shard by tenant ID.', isFinal: true });
        live.callbacks.onStateChange('AI_SPEAKING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'How would you handle hot shards?', isFinal: true });
      });

      // Drain audio -> LISTENING starts a fresh 9 s countdown.
      act(() => {
        live.callbacks.onStateChange('LISTENING');
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });

      // Candidate starts answering within 9 s -> resets the timer so no cue fires at the 9 s mark.
      act(() => {
        live.callbacks.onTranscript({ speaker: 'CANDIDATE', text: 'For hot shards...', isFinal: false });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      expect(live.sendText).toHaveBeenCalledTimes(2);
    });
  });

  describe('Typed interview mode (PK-4, #156)', () => {
    it('skips microphone and voice adapter setup, displays typed badge, and requests opening question', async () => {
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'typed-sess-1',
          userId: 'usr-1',
          role: 'software-engineer',
          mode: 'typed',
          status: 'LIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          turns: [],
        },
      });

      vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'turn-1',
          sessionId: 'typed-sess-1',
          speaker: 'AI',
          text: 'Welcome to your typed interview. Describe your experience with Node.js.',
          turnIndex: 1,
          timestampSec: 0,
          createdAt: new Date().toISOString(),
        },
      });

      renderRoom('typed-sess-1');

      // Microphone adapters are completely bypassed
      expect(mockState.liveInstances).toHaveLength(0);
      expect(mockState.browserInstances).toHaveLength(0);

      // Header indicates typed mode
      expect(await screen.findByText(/typed mode/i)).toBeInTheDocument();

      // Automatically requested opening question with remaining seconds
      await waitFor(() => {
        expect(api.postNextQuestion).toHaveBeenCalledWith('typed-sess-1', expect.any(Number));
        expect(
          screen.getByText('"Welcome to your typed interview. Describe your experience with Node.js."')
        ).toBeInTheDocument();
      });

      // Renders typed answer card, not microphone card
      expect(screen.getByRole('textbox', { name: /Type your interview answer/i })).toBeInTheDocument();
      expect(screen.queryByText('Your Microphone')).not.toBeInTheDocument();
    });

    it('candidate types answer, calls postTurn and postNextQuestion, and repeats loop', async () => {
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'typed-sess-2',
          userId: 'usr-1',
          role: 'software-engineer',
          mode: 'typed',
          status: 'LIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          turns: [
            {
              id: 'turn-1',
              sessionId: 'typed-sess-2',
              speaker: 'AI',
              text: 'What are the main advantages of TypeScript?',
              turnIndex: 1,
              timestampSec: 0,
              createdAt: new Date().toISOString(),
            },
          ],
        },
      });

      vi.mocked(api.postTurn).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'turn-2',
          sessionId: 'typed-sess-2',
          speaker: 'CANDIDATE',
          text: 'TypeScript provides static typing and early error detection.',
          turnIndex: 2,
          timestampSec: 10,
          createdAt: new Date().toISOString(),
        },
      });

      vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'turn-3',
          sessionId: 'typed-sess-2',
          speaker: 'AI',
          text: 'Great. How do you handle asynchronous operations in TypeScript?',
          turnIndex: 3,
          timestampSec: 15,
          createdAt: new Date().toISOString(),
        },
      });

      renderRoom('typed-sess-2');

      expect(
        await screen.findByText('"What are the main advantages of TypeScript?"')
      ).toBeInTheDocument();

      const textarea = screen.getByRole('textbox', { name: /Type your interview answer/i });
      fireEvent.change(textarea, {
        target: { value: 'TypeScript provides static typing and early error detection.' },
      });

      const submitBtn = screen.getByRole('button', { name: /Submit Answer/i });
      expect(submitBtn).toBeEnabled();
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(api.postTurn).toHaveBeenCalledWith(
          'typed-sess-2',
          'CANDIDATE',
          'TypeScript provides static typing and early error detection.'
        );
        expect(api.postNextQuestion).toHaveBeenCalledWith('typed-sess-2', expect.any(Number));
      });

      // Next question arrives and is displayed
      expect(
        await screen.findByText(
          '"Great. How do you handle asynchronous operations in TypeScript?"'
        )
      ).toBeInTheDocument();

      // Textarea resets ready for next answer
      expect(textarea).toHaveValue('');
    });

    it('dynamically switches from voice mode to typed mode via Type instead', async () => {
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'voice-to-typed',
          userId: 'usr-1',
          role: 'software-engineer',
          mode: 'voice',
          status: 'LIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          turns: [],
        },
      });

      vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'turn-next-1',
          sessionId: 'voice-to-typed',
          speaker: 'AI',
          text: 'Opening question after switching to typed mode.',
          turnIndex: 1,
          timestampSec: 0,
          createdAt: new Date().toISOString(),
        },
      });

      renderRoom('voice-to-typed');

      // Starts in voice mode with GeminiLive
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));
      const liveAdapter = mockState.liveInstances[0];

      // "Type instead" button is present
      const typeInsteadBtn = await screen.findByRole('button', { name: /Type instead/i });
      fireEvent.click(typeInsteadBtn);

      // Live adapter is disconnected
      expect(liveAdapter.disconnect).toHaveBeenCalled();

      // UI switches to typed mode
      expect(await screen.findByText(/typed mode/i)).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: /Type your interview answer/i })).toBeInTheDocument();
    });

    it('ends a typed interview and navigates to feedback', async () => {
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'typed-end',
          userId: 'usr-1',
          role: 'software-engineer',
          mode: 'typed',
          status: 'LIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          turns: [],
        },
      });

      vi.mocked(api.endSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'typed-end',
          userId: 'usr-1',
          role: 'software-engineer',
          mode: 'typed',
          status: 'ENDED',
          startedAt: new Date().toISOString(),
          endedAt: new Date().toISOString(),
          turns: [],
        },
      });

      renderRoom('typed-end');

      fireEvent.click(await screen.findByRole('button', { name: 'End Interview' }));
      fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/ }));

      await waitFor(() => {
        expect(api.endSession).toHaveBeenCalledWith('typed-end');
        expect(screen.getByText('Feedback page')).toBeInTheDocument();
      });
    });

    it('passes remainingSeconds under 2 minutes to request wrap-up in typed mode (FX-5, #333)', async () => {
      const startedAt = new Date(Date.now() - (13 * 60 + 30) * 1000).toISOString();
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'typed-wrapup',
          userId: 'usr-1',
          role: 'software-engineer',
          mode: 'typed',
          status: 'LIVE',
          startedAt,
          endedAt: null,
          turns: [
            {
              id: 'turn-1',
              sessionId: 'typed-wrapup',
              speaker: 'AI',
              text: 'How would you scale this service?',
              turnIndex: 1,
              timestampSec: 600,
              createdAt: startedAt,
            },
          ],
        },
      });

      vi.mocked(api.postTurn).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'turn-2',
          sessionId: 'typed-wrapup',
          speaker: 'CANDIDATE',
          text: 'Add horizontal read replicas and a distributed cache.',
          turnIndex: 2,
          timestampSec: 810,
          createdAt: new Date().toISOString(),
        },
      });

      vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'turn-3',
          sessionId: 'typed-wrapup',
          speaker: 'AI',
          text: 'Before we wrap up, what single tradeoff worries you most?',
          turnIndex: 3,
          timestampSec: 811,
          createdAt: new Date().toISOString(),
        },
      });

      renderRoom('typed-wrapup');

      const textarea = await screen.findByRole('textbox', { name: /Type your interview answer/i });
      fireEvent.change(textarea, {
        target: { value: 'Add horizontal read replicas and a distributed cache.' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Submit Answer/i }));

      await waitFor(() => {
        expect(api.postNextQuestion).toHaveBeenCalledTimes(1);
      });
      const [calledSessionId, remainingSec] = vi.mocked(api.postNextQuestion).mock.calls[0];
      expect(calledSessionId).toBe('typed-wrapup');
      expect(remainingSec).toBeGreaterThan(0);
      expect(remainingSec).toBeLessThanOrEqual(120);
    });
  });

  describe('Interview failure screen with Retry and Type instead (K-3, #148)', () => {
    it('shows failure screen when Live fails and fallback also fails, and allows Type instead', async () => {
      vi.mocked(api.postNextQuestion).mockResolvedValueOnce({
        success: true,
        data: makeTurn({ id: 'ai-typed-1', text: 'Typed mode question: Explain ACID properties.' }),
      });

      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      // 1. Live fails
      const live = mockState.liveInstances[0];
      await act(async () => {
        live.callbacks.onError?.('Live token timeout');
      });

      await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));
      const browser = mockState.browserInstances[0];

      // 2. Fallback also fails
      await act(async () => {
        browser.callbacks.onError?.('Microphone permission denied');
      });

      // 3. Failure screen is shown
      await waitFor(() => {
        expect(screen.getByTestId('voice-failure-screen')).toBeInTheDocument();
        expect(screen.getByText('Voice Connection Unavailable')).toBeInTheDocument();
        expect(screen.getByText('Microphone permission denied')).toBeInTheDocument();
      });

      const failureScreen = screen.getByTestId('voice-failure-screen');
      expect(within(failureScreen).getByRole('button', { name: /^Retry$/i })).toBeInTheDocument();
      expect(within(failureScreen).getByRole('button', { name: /Type instead/i })).toBeInTheDocument();
      expect(within(failureScreen).getByRole('button', { name: /End Interview/i })).toBeInTheDocument();

      // 4. Test "Type instead"
      await act(async () => {
        fireEvent.click(within(failureScreen).getByRole('button', { name: /Type instead/i }));
      });

      await waitFor(() => {
        expect(screen.queryByTestId('voice-failure-screen')).not.toBeInTheDocument();
        expect(screen.getByText('Typed Mode')).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: /Type your interview answer/i })).toBeInTheDocument();
      });
    });

    it('allows candidate to Retry connection from failure screen', async () => {
      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      // 1. Live fails
      await act(async () => {
        mockState.liveInstances[0].callbacks.onError?.('WebSocket dropped');
      });

      await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));

      // 2. Fallback fails
      await act(async () => {
        mockState.browserInstances[0].callbacks.onError?.('Speech recognition unsupported');
      });

      await waitFor(() => {
        expect(screen.getByTestId('voice-failure-screen')).toBeInTheDocument();
      });

      // 3. Click Retry
      const failureScreen = screen.getByTestId('voice-failure-screen');
      await act(async () => {
        fireEvent.click(within(failureScreen).getByRole('button', { name: /^Retry$/i }));
      });

      // Live instance is created again
      await waitFor(() => {
        expect(mockState.liveInstances.length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByTestId('voice-failure-screen')).not.toBeInTheDocument();
      });
    });

    it('allows candidate to End Interview from failure screen with confirmation dialog', async () => {
      vi.mocked(api.endSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 's1',
          userId: 'u1',
          role: 'software-engineer',
          status: 'ENDED',
          startedAt: new Date().toISOString(),
          endedAt: new Date().toISOString(),
          turns: [],
        },
      });

      renderRoom();
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      // 1. Live fails
      await act(async () => {
        mockState.liveInstances[0].callbacks.onError?.('Connection aborted');
      });

      await waitFor(() => expect(mockState.browserInstances).toHaveLength(1));

      // 2. Fallback fails
      await act(async () => {
        mockState.browserInstances[0].callbacks.onError?.('Audio capture failed');
      });

      await waitFor(() => {
        expect(screen.getByTestId('voice-failure-screen')).toBeInTheDocument();
      });

      // 3. Click End Interview inside failure screen
      const failureScreen = screen.getByTestId('voice-failure-screen');
      fireEvent.click(within(failureScreen).getByRole('button', { name: /End Interview/i }));

      // Opens confirmation dialog
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Yes, End Interview/i }));

      await waitFor(() => {
        expect(api.endSession).toHaveBeenCalledWith('s1');
        expect(screen.getByText('Feedback page')).toBeInTheDocument();
      });
    });
  });

  describe('graceful 2-minute wrap-up (K-6, #151)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('sends 2-minute wrap-up cue when remaining time drops to <= 120s and does not repeat', async () => {
      // 13 minutes elapsed out of 15 minutes limit -> exactly 120s remaining
      const startedAt = new Date(Date.now() - 13 * 60 * 1000).toISOString();
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 's-wrap',
          userId: 'user-1',
          role: 'software-engineer',
          status: 'LIVE',
          startedAt,
          endedAt: null,
          turns: [],
        },
      });

      renderRoom('s-wrap');
      await waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      const live = mockState.liveInstances[0];

      await waitFor(() => {
        expect(live.sendText).toHaveBeenCalledWith('2 minutes remain; start wrapping up');
      });

      expect(
        live.sendText.mock.calls.filter(([arg]) => arg === '2 minutes remain; start wrapping up')
      ).toHaveLength(1);
    });
  });

  describe('accessibility audit (PN-5)', () => {
    it('has no accessibility violations in active interview state', async () => {
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 's1',
          userId: 'user-1',
          role: 'software-engineer',
          status: 'LIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          turns: [
            { id: 't1', sessionId: 's1', turnIndex: 1, timestampSec: 0, speaker: 'AI', text: 'Welcome! Tell me about yourself.', createdAt: new Date().toISOString() },
            { id: 't2', sessionId: 's1', turnIndex: 2, timestampSec: 5.2, speaker: 'CANDIDATE', text: 'I am a software engineer with 5 years experience.', createdAt: new Date().toISOString() },
          ],
        },
      });

      const { container } = renderRoom('s1');
      await screen.findByText('Welcome! Tell me about yourself.');
      expect(await axe(container)).toHaveNoViolations();
    });

    it('has no accessibility violations when end interview confirmation dialog is open', async () => {
      vi.mocked(api.getSession).mockResolvedValueOnce({
        success: true,
        data: {
          id: 's1',
          userId: 'user-1',
          role: 'software-engineer',
          status: 'LIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          turns: [],
        },
      });

      const { container } = renderRoom('s1');
      await screen.findByRole('button', { name: /end interview/i });
      fireEvent.click(screen.getByRole('button', { name: /end interview/i }));
      await screen.findByRole('dialog');

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('tab visibility pause (FX-2, #330)', () => {
    afterEach(() => {
      vi.useRealTimers();
      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
      });
    });

    it('pauses the adapter, shows a paused notice, and clears the thinking timer when hidden; resumes when visible', async () => {
      vi.useFakeTimers();
      vi.mocked(api.getSession).mockResolvedValueOnce(makeSession());
      vi.mocked(api.postTurn).mockResolvedValue({ success: true, data: makeTurn() });

      renderRoom('s-vis');
      await vi.waitFor(() => expect(mockState.liveInstances).toHaveLength(1));

      const live = mockState.liveInstances[0];
      act(() => {
        live.callbacks.onStateChange('LISTENING');
        live.callbacks.onTranscript({ speaker: 'AI', text: 'Explain event loops.', isFinal: true });
      });

      // Switch tab to hidden
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(live.setPaused).toHaveBeenCalledWith(true);
      expect(
        screen.getByText('Interview paused while tab is hidden. Return to this tab to resume.')
      ).toBeInTheDocument();

      // Thinking prompt must not fire while tab is hidden
      live.sendText.mockClear();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });
      expect(live.sendText).not.toHaveBeenCalled();

      // Switch back to visible
      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(live.setPaused).toHaveBeenLastCalledWith(false);
      expect(
        screen.queryByText('Interview paused while tab is hidden. Return to this tab to resume.')
      ).not.toBeInTheDocument();

      // Thinking prompt resumes working after returning to visible
      await act(async () => {
        await vi.advanceTimersByTimeAsync(9000);
      });
      expect(live.sendText).toHaveBeenCalledWith('[the candidate is thinking; offer brief encouragement]');
    });
  });
});
