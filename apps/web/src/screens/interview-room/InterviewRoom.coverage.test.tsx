import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { InterviewRoom } from './InterviewRoom';
import * as api from '../../lib/api';
import type { VoiceAdapterCallbacks } from '../../lib/voiceAdapter';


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

function session(status: 'LIVE' | 'ENDED', mode: 'voice' | 'typed' = 'voice') {
  return {
    success: true,
    data: {
      id: 's1',
      userId: 'usr-1',
      role: 'software-engineer',
      mode,
      status,
      startedAt: new Date().toISOString(),
      endedAt: status === 'ENDED' ? new Date().toISOString() : null,
      turns: [],
    },
  } as never;
}

async function renderRoom() {
  render(
    <MemoryRouter initialEntries={['/interview/s1']}>
      <Routes>
        <Route path="/interview/:sessionId" element={<InterviewRoom />} />
        <Route path="/dashboard" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
  await act(async () => {});
}

describe('InterviewRoom (coverage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.liveInstances = [];
    mockState.browserInstances = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offers a way back to the dashboard once the interview has ended', async () => {
    vi.mocked(api.getSession).mockResolvedValue(session('ENDED'));
    await renderRoom();
    fireEvent.click(screen.getByRole('button', { name: /back to dashboard/i }));
    expect(screen.getByText('Dashboard page')).toBeInTheDocument();
  });

  it('opens and closes the spoken-turn accessibility fallback during a live voice interview', async () => {
    vi.mocked(api.getSession).mockResolvedValue(session('LIVE'));
    await renderRoom();
    const open = screen.getByRole('button', { name: /use spoken-turn accessibility fallback/i });
    fireEvent.click(open);
    expect(screen.getByPlaceholderText(/speak via accessibility fallback/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /hide microphone accessibility fallback/i }));
    expect(screen.queryByPlaceholderText(/speak via accessibility fallback/i)).not.toBeInTheDocument();
  });
});
