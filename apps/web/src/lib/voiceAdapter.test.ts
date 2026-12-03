import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserWebSpeechVoiceAdapter, type VoiceAdapterCallbacks } from './voiceAdapter';
import { setPreferredMicId } from './audio';

interface MockSpeechRecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface MockSpeechRecognitionEvent {
  resultIndex: number;
  results: MockSpeechRecognitionResult[];
}

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];

  continuous = false;
  interimResults = false;
  lang = '';
  onresult: ((event: MockSpeechRecognitionEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  start = vi.fn();
  stop = vi.fn();

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  simulateResult(transcript: string, isFinal = true) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal, 0: { transcript } }],
    });
  }
}

class MockUtterance {
  static instances: MockUtterance[] = [];

  text: string;
  rate = 1;
  pitch = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
    MockUtterance.instances.push(this);
  }
}

class MockAudioContext {
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
  createAnalyser = vi.fn(() => ({
    fftSize: 256,
    frequencyBinCount: 16,
    getByteFrequencyData: vi.fn(),
  }));
  close = vi.fn().mockResolvedValue(undefined);
}

const micTrack = { stop: vi.fn(), enabled: true };
const micStream = {
  getTracks: () => [micTrack],
  getAudioTracks: () => [micTrack],
};

function makeCallbacks(): VoiceAdapterCallbacks {
  return {
    onStateChange: vi.fn(),
    onTranscript: vi.fn(),
    onAudioLevel: vi.fn(),
    onError: vi.fn(),
  };
}

function setSpeechSynthesis(value: unknown) {
  Object.defineProperty(window, 'speechSynthesis', {
    value,
    configurable: true,
    writable: true,
  });
}

function makeMockSpeechSynthesis(voices: Array<{ name: string }> = [{ name: 'English Voice' }]) {
  const listeners = new Map<string, Set<() => void>>();
  let currentVoices = voices;

  return {
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    speak: vi.fn((utterance: MockUtterance) => {
      utterance.onend?.();
    }),
    getVoices: vi.fn(() => currentVoices),
    addEventListener: vi.fn((type: string, listener: () => void) => {
      const set = listeners.get(type) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(type, set);
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      listeners.get(type)?.delete(listener);
    }),
    setVoices(nextVoices: Array<{ name: string }>) {
      currentVoices = nextVoices;
    },
    emitVoicesChanged() {
      listeners.get('voiceschanged')?.forEach((fn) => fn());
    },
  };
}

describe('BrowserWebSpeechVoiceAdapter', () => {
  const originalSpeechSynthesisDesc = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');

  beforeEach(() => {
    sessionStorage.clear();
    MockSpeechRecognition.instances = [];
    MockUtterance.instances = [];
    vi.clearAllMocks();

    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn().mockResolvedValue(micStream) },
      configurable: true,
    });
    setSpeechSynthesis(makeMockSpeechSynthesis());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalSpeechSynthesisDesc) {
      Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesisDesc);
    } else {
      Reflect.deleteProperty(window, 'speechSynthesis');
    }
  });

  it('ignores late speech recognition results arriving after finishCandidateTurn stops listening', async () => {
    vi.useFakeTimers();
    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    await adapter.speakAiQuestion('First question?');
    const recognition = MockSpeechRecognition.instances[0];

    recognition.simulateResult('I built a caching service in Redis.');
    adapter.finishCandidateTurn();

    expect(callbacks.onTranscript).toHaveBeenLastCalledWith({
      speaker: 'CANDIDATE',
      text: 'I built a caching service in Redis.',
      isFinal: true,
    });
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('PROCESSING');

    vi.mocked(callbacks.onTranscript).mockClear();
    vi.mocked(callbacks.onStateChange).mockClear();

    // Browser speech APIs can fire a delayed onresult right after recognition.stop().
    recognition.simulateResult('in Redis.', true);
    await vi.advanceTimersByTimeAsync(6000);

    expect(callbacks.onTranscript).not.toHaveBeenCalled();
    expect(callbacks.onStateChange).not.toHaveBeenCalled();
  });

  it('clears stale partial text and pending silence timer when a new AI question starts', async () => {
    vi.useFakeTimers();
    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    await adapter.speakAiQuestion('First question?');
    const recognition = MockSpeechRecognition.instances[0];

    // Candidate starts speaking partially but question changes before turn finishes.
    recognition.simulateResult('stale fragment', false);
    expect(callbacks.onTranscript).toHaveBeenLastCalledWith({
      speaker: 'CANDIDATE',
      text: 'stale fragment',
      isFinal: false,
    });

    await adapter.speakAiQuestion('Second question?');
    expect(callbacks.onTranscript).toHaveBeenCalledWith({
      speaker: 'CANDIDATE',
      text: '',
      isFinal: false,
    });

    vi.mocked(callbacks.onTranscript).mockClear();
    await vi.advanceTimersByTimeAsync(6000);
    expect(callbacks.onTranscript).not.toHaveBeenCalled();

    recognition.simulateResult('Fresh answer only.');
    adapter.finishCandidateTurn();
    expect(callbacks.onTranscript).toHaveBeenLastCalledWith({
      speaker: 'CANDIDATE',
      text: 'Fresh answer only.',
      isFinal: true,
    });
  });

  it('waits 5 seconds of silence before auto-submitting instead of 2.4 seconds, while allowing early finish', async () => {
    vi.useFakeTimers();
    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    await adapter.speakAiQuestion('Tell me about Postgres indexing.');
    const recognition = MockSpeechRecognition.instances[0];

    recognition.simulateResult('We used B-tree indexes');
    await vi.advanceTimersByTimeAsync(4999);
    expect(vi.mocked(callbacks.onTranscript).mock.calls.filter(([e]) => e.isFinal)).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(callbacks.onTranscript).toHaveBeenLastCalledWith({
      speaker: 'CANDIDATE',
      text: 'We used B-tree indexes',
      isFinal: true,
    });

    // Clicking Done Speaking immediately submits without waiting for the 5s timer.
    await adapter.startListening();
    recognition.simulateResult('And partial indexes for hot rows.');
    adapter.finishCandidateTurn();
    expect(callbacks.onTranscript).toHaveBeenLastCalledWith({
      speaker: 'CANDIDATE',
      text: 'And partial indexes for hot rows.',
      isFinal: true,
    });
  });

  it('warns once when no speaking voices are available and moves cleanly to listening', async () => {
    const emptySynth = makeMockSpeechSynthesis([]);
    // Omit event target methods so getVoices() === [] settles immediately.
    setSpeechSynthesis({
      cancel: emptySynth.cancel,
      speak: emptySynth.speak,
      getVoices: emptySynth.getVoices,
    });

    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    await adapter.speakAiQuestion('Question 1?');
    await adapter.speakAiQuestion('Question 2?');

    expect(emptySynth.speak).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/no browser speaking voices/i));
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
  });

  it('waits briefly for lazy voiceschanged population before warning', async () => {
    vi.useFakeTimers();
    const synth = makeMockSpeechSynthesis([]);
    setSpeechSynthesis(synth);

    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    const speakPromise = adapter.speakAiQuestion('Question 1?');
    await vi.advanceTimersByTimeAsync(50);
    synth.setVoices([{ name: 'Chrome OS Voice' }]);
    synth.emitVoicesChanged();
    await speakPromise;

    expect(callbacks.onError).not.toHaveBeenCalled();
    expect(synth.speak).toHaveBeenCalledTimes(1);
  });

  it('warns once when speechSynthesis is unavailable in the browser', async () => {
    Reflect.deleteProperty(window, 'speechSynthesis');

    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    await adapter.speakAiQuestion('Question 1?');

    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/no browser speaking voices/i));
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
  });

  it('does not start recognition if disconnected while AI speech is playing', async () => {
    const synth = makeMockSpeechSynthesis([{ name: 'English Voice' }]);
    synth.speak.mockImplementation(() => {});
    setSpeechSynthesis(synth);

    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s1', callbacks);

    const recognition = MockSpeechRecognition.instances[0];
    const speaking = adapter.speakAiQuestion('Closing question?');
    await vi.waitFor(() => expect(MockUtterance.instances).toHaveLength(1));
    const utterance = MockUtterance.instances[0];

    adapter.disconnect();
    utterance.onerror?.();
    await speaking;

    expect(recognition.start).not.toHaveBeenCalled();
  });

  it('requests preferred microphone deviceId when present in sessionStorage', async () => {
    setPreferredMicId('fallback-mic-789');
    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s-pref', callbacks);

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: { deviceId: { exact: 'fallback-mic-789' } },
    });
  });

  it('falls back to default microphone if preferred device triggers OverconstrainedError', async () => {
    setPreferredMicId('unplugged-mic');
    const getUserMedia = vi.fn()
      .mockRejectedValueOnce(new DOMException('Overconstrained', 'OverconstrainedError'))
      .mockResolvedValueOnce(micStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s-fallback', callbacks);

    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      audio: { deviceId: { exact: 'unplugged-mic' } },
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: true,
    });
  });

  it('pauses mic track and recognition when paused and restores on resume unless muted (FX-2, #330)', async () => {
    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s-pause', callbacks);
    await adapter.speakAiQuestion('Tell me about yourself.');

    const recognition = MockSpeechRecognition.instances[0];
    expect(micTrack.enabled).toBe(true);

    adapter.setPaused(true);
    expect(micTrack.enabled).toBe(false);
    expect(recognition.stop).toHaveBeenCalled();

    adapter.setPaused(false);
    expect(micTrack.enabled).toBe(true);
    expect(recognition.start).toHaveBeenCalledTimes(2);

    adapter.setMuted(true);
    adapter.setPaused(true);
    adapter.setPaused(false);
    expect(micTrack.enabled).toBe(false);
  });

  it('preserves partial candidate transcript across pause and auto-submits after silence on resume (FX-2, #330)', async () => {
    vi.useFakeTimers();
    try {
      const adapter = new BrowserWebSpeechVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('s-partial', callbacks);
      await adapter.speakAiQuestion('Walk me through your project.');

      const recognition = MockSpeechRecognition.instances[0];
      recognition.simulateResult('I built an API', false);
      vi.mocked(callbacks.onTranscript).mockClear();

      // Pause while candidate is mid-answer: silence timer should stop, partial text preserved.
      adapter.setPaused(true);
      await vi.advanceTimersByTimeAsync(6000);
      expect(callbacks.onTranscript).not.toHaveBeenCalled();

      // Resume: recognition restarts with CANDIDATE_SPEAKING and silence timer finishes submitting.
      adapter.setPaused(false);
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('CANDIDATE_SPEAKING');

      await vi.advanceTimersByTimeAsync(5000);
      expect(callbacks.onTranscript).toHaveBeenLastCalledWith({
        speaker: 'CANDIDATE',
        text: 'I built an API',
        isFinal: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('defers speechSynthesis.speak if paused while waiting for voices until resumed (FX-2, #330)', async () => {
    vi.useFakeTimers();
    try {
      const synth = window.speechSynthesis as unknown as ReturnType<typeof makeMockSpeechSynthesis>;
      synth.setVoices([]);

      const adapter = new BrowserWebSpeechVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('s-wait-voices', callbacks);

      const speakPromise = adapter.speakAiQuestion('Tell me about a challenge.');
      adapter.setPaused(true);

      synth.setVoices([{ name: 'English Voice' }]);
      synth.emitVoicesChanged();
      await Promise.resolve();

      // Should not start speaking while tab is paused.
      expect(synth.speak).not.toHaveBeenCalled();

      adapter.setPaused(false);
      await speakPromise;
      expect(synth.speak).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses speakAiQuestion fallback timeout while hidden and resumes TTS instead of timing out (FX-2, #330)', async () => {
    vi.useFakeTimers();
    try {
      const synth = window.speechSynthesis as unknown as ReturnType<typeof makeMockSpeechSynthesis>;
      synth.speak.mockImplementation(() => {});

      const adapter = new BrowserWebSpeechVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('s-tts-fallback', callbacks);

      let settled = false;
      const speakPromise = adapter.speakAiQuestion('Short question.').then(() => {
        settled = true;
      });
      await Promise.resolve();
      expect(synth.speak).toHaveBeenCalledTimes(1);
      synth.cancel.mockClear();

      // Hide tab right after TTS starts, then stay hidden longer than the fallback timeout (12s max).
      adapter.setPaused(true);
      expect(synth.pause).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(15000);
      expect(settled).toBe(false);
      expect(synth.cancel).not.toHaveBeenCalled();

      // Resume tab: TTS resumes and completes normally via onend.
      adapter.setPaused(false);
      expect(synth.resume).toHaveBeenCalledTimes(1);
      expect(settled).toBe(false);

      const spokenUtterance = synth.speak.mock.calls[0]?.[0] as MockUtterance | undefined;
      spokenUtterance?.onend?.();
      await speakPromise;
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports microphone permission failure on non-OverconstrainedError and covers recognition error/restart paths', async () => {
    const getUserMedia = vi.fn().mockRejectedValueOnce(new Error('Permission denied'));
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    const adapter = new BrowserWebSpeechVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('s-err', callbacks);

    expect(callbacks.onError).toHaveBeenCalledWith(
      expect.stringMatching(/Microphone permission was denied/i)
    );

    const recognition = MockSpeechRecognition.instances[0];
    vi.mocked(callbacks.onError!).mockClear();

    // Ignored normal recognition errors
    recognition.onerror?.({ error: 'no-speech' });
    recognition.onerror?.({ error: 'aborted' });
    expect(callbacks.onError).not.toHaveBeenCalled();

    // Surfaced fatal recognition errors
    recognition.onerror?.({ error: 'not-allowed' });
    recognition.onerror?.({ error: 'service-not-allowed' });
    recognition.onerror?.({ error: 'network' });
    recognition.onerror?.({ error: 'audio-capture' });
    recognition.onerror?.({ error: 'language-not-supported' });
    expect(callbacks.onError).toHaveBeenCalledTimes(5);

    // onend auto-restarts while actively listening and swallows restart exceptions
    await adapter.startListening();
    recognition.start.mockImplementationOnce(() => {
      throw new Error('already started');
    });
    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(2);
  });

  it('handles speakAiQuestion fallback timeout, speak throw, muted completion, and disconnect during pause', async () => {
    vi.useFakeTimers();
    try {
      const synth = window.speechSynthesis as unknown as ReturnType<typeof makeMockSpeechSynthesis>;
      synth.speak.mockImplementation(() => {});

      const adapter = new BrowserWebSpeechVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('s-tts-edge', callbacks);

      // Muted while AI finishes speaking via fallback timeout -> transitions to IDLE
      adapter.setMuted(true);
      const speak1 = adapter.speakAiQuestion('Hi.');
      await vi.advanceTimersByTimeAsync(2200);
      await speak1;
      expect(synth.cancel).toHaveBeenCalled();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('IDLE');

      // Unmuting resumes listening; finishCandidateTurn with no speech returns to LISTENING
      adapter.setMuted(false);
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
      adapter.finishCandidateTurn();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');

      // sendText is a safe no-op
      adapter.sendText('cue');

      // speechSynthesis.speak throwing still settles cleanly
      synth.speak.mockImplementationOnce(() => {
        throw new Error('synth error');
      });
      await adapter.speakAiQuestion('Fallback question');

      // Disconnecting while paused inside speakAiQuestion resolves without speaking
      synth.speak.mockClear();
      synth.setVoices([]);
      const speakWhilePaused = adapter.speakAiQuestion('Wait then disconnect');
      adapter.setPaused(true);
      synth.setVoices([{ name: 'Voice' }]);
      synth.emitVoicesChanged();
      await Promise.resolve();
      adapter.disconnect();
      await speakWhilePaused;
      expect(synth.speak).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('interrupts AI speech when startListening is called, times out voiceschanged, and samples audio levels', async () => {
    vi.useFakeTimers();
    try {
      let rafCallback: FrameRequestCallback | undefined;
      vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => {
        rafCallback = cb;
        return 7;
      }));
      const cancelRaf = vi.fn();
      vi.stubGlobal('cancelAnimationFrame', cancelRaf);

      const synth = window.speechSynthesis as unknown as ReturnType<typeof makeMockSpeechSynthesis>;
      synth.setVoices([]);
      synth.speak.mockImplementation(() => {});

      const adapter = new BrowserWebSpeechVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('s-raf', callbacks);

      // RAF tick emits audio level (0 when muted, normalized otherwise)
      rafCallback?.(0);
      expect(callbacks.onAudioLevel).toHaveBeenCalledWith(0);

      // Empty voiceschanged followed by 250ms timeout warns once
      const noVoicesPromise = adapter.speakAiQuestion('No voices arrive');
      synth.emitVoicesChanged(); // still empty -> ignored
      await vi.advanceTimersByTimeAsync(250);
      await noVoicesPromise;
      expect(callbacks.onError).toHaveBeenCalledWith(expect.stringMatching(/no browser speaking voices/i));

      // startListening interrupts active AI speech
      synth.setVoices([{ name: 'English Voice' }]);
      const speaking = adapter.speakAiQuestion('Longer AI question');
      await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
      await adapter.startListening();
      expect(synth.cancel).toHaveBeenCalled();
      MockUtterance.instances[MockUtterance.instances.length - 1]?.onend?.();
      await speaking;

      // disconnect cancels animation frame and handles close() error gracefully
      adapter.disconnect();
      // Calling startListening after disconnect is a no-op
      await adapter.startListening();
      expect(cancelRaf).toHaveBeenCalledWith(7);
    } finally {
      vi.useRealTimers();
    }
  });
});
