import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GeminiLiveVoiceAdapter, pcm16Rms, SPEECH_RMS_THRESHOLD } from './geminiLiveAdapter';
import { setPreferredMicId } from './audio';
import { getVoiceToken } from './api';
import type { VoiceAdapterCallbacks } from './voiceAdapter';

vi.mock('./api', () => ({
  getVoiceToken: vi.fn(),
}));

const mockPlaybackQueue = {
  pendingCount: 0,
  onDrained: undefined as (() => void) | undefined,
  enqueue: vi.fn(() => {
    mockPlaybackQueue.pendingCount += 1;
  }),
  stop: vi.fn(() => {
    mockPlaybackQueue.pendingCount = 0;
  }),
  drain() {
    mockPlaybackQueue.pendingCount = 0;
    mockPlaybackQueue.onDrained?.();
  },
};

vi.mock('./audio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./audio')>()),
  PlaybackQueue: class {
    constructor(_ctx: unknown, _sampleRate?: number, onDrained?: () => void) {
      mockPlaybackQueue.pendingCount = 0;
      mockPlaybackQueue.onDrained = onDrained;
      return mockPlaybackQueue;
    }
  },
}));

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static CONNECTING = 0;
  static OPEN = 1;

  readyState = MockWebSocket.CONNECTING;
  sentMessages: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  url: string;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sentMessages.push(data);
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }

  simulateOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  simulateMessage(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  sent() {
    return this.sentMessages.map((message) => JSON.parse(message));
  }
}

class MockAudioWorkletNode {
  static instances: MockAudioWorkletNode[] = [];

  connect = vi.fn();
  disconnect = vi.fn();
  port = {
    onmessage: null as ((event: { data: ArrayBuffer }) => void) | null,
  };

  context: MockAudioContext;
  name: string;

  constructor(context: MockAudioContext, name: string) {
    this.context = context;
    this.name = name;
    MockAudioWorkletNode.instances.push(this);
  }
}

class MockAudioContext {
  static instances: MockAudioContext[] = [];

  state = 'running';
  destination = {};
  audioWorklet = {
    addModule: vi.fn().mockResolvedValue(undefined),
  };
  suspend = vi.fn().mockImplementation(() => {
    this.state = 'suspended';
    return Promise.resolve();
  });
  resume = vi.fn().mockImplementation(() => {
    this.state = 'running';
    return Promise.resolve();
  });
  close = vi.fn().mockResolvedValue(undefined);
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
  createAnalyser = vi.fn(() => ({
    frequencyBinCount: 128,
    getByteFrequencyData: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }));

  constructor() {
    MockAudioContext.instances.push(this);
  }
}

const micTrack = { stop: vi.fn(), enabled: true };
const micStream = {
  getTracks: () => [micTrack],
  getAudioTracks: () => [micTrack],
};
const getUserMedia = vi.fn();

function makeCallbacks(): VoiceAdapterCallbacks {
  return { onStateChange: vi.fn(), onTranscript: vi.fn(), onAudioLevel: vi.fn(), onError: vi.fn() };
}

async function connectReady(sessionId = 'session-1') {
  const adapter = new GeminiLiveVoiceAdapter();
  const callbacks = makeCallbacks();
  await adapter.connect(sessionId, callbacks);
  const ws = MockWebSocket.instances[MockWebSocket.instances.length - 1];
  ws.simulateOpen();
  ws.simulateMessage({ setupComplete: {} });
  await Promise.resolve();
  return { adapter, callbacks, ws };
}

describe('GeminiLiveVoiceAdapter (VI-1, #130)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    micTrack.enabled = true;
    MockWebSocket.instances = [];
    MockAudioContext.instances = [];
    MockAudioWorkletNode.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('AudioWorkletNode', MockAudioWorkletNode);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });
    getUserMedia.mockResolvedValue(micStream);
    vi.mocked(getVoiceToken).mockResolvedValue('test-token-123');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sends setup without model or systemInstruction, and streams the mic only after setupComplete', async () => {
    const adapter = new GeminiLiveVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('session-1', callbacks);

    const ws = MockWebSocket.instances[0];
    expect(ws.url).toContain('access_token=test-token-123');

    ws.simulateOpen();
    const [{ setup }] = ws.sent();
    expect(setup.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(setup.realtimeInputConfig).toEqual({
      automaticActivityDetection: {
        disabled: false,
        endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
        silenceDurationMs: 2000,
      },
    });
    expect(setup.model).toBeUndefined();
    expect(setup.systemInstruction).toBeUndefined();
    expect(MockAudioContext.instances).toHaveLength(1); // output only, no mic capture yet

    ws.simulateMessage({ setupComplete: {} });
    expect(MockAudioContext.instances).toHaveLength(2);
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
  });

  it('plays a spoken AI turn and reports both transcripts', async () => {
    const { callbacks, ws } = await connectReady();

    ws.simulateMessage({
      serverContent: {
        outputTranscription: { text: 'Hello, welcome to your mock interview.' },
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQID' } }] },
      },
    });
    expect(callbacks.onTranscript).toHaveBeenCalledWith({
      speaker: 'AI',
      text: 'Hello, welcome to your mock interview.',
      isFinal: false,
    });
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('AI_SPEAKING');
    expect(mockPlaybackQueue.enqueue).toHaveBeenCalled();

    ws.simulateMessage({ serverContent: { inputTranscription: { text: 'Thank you for having me.' } } });
    expect(callbacks.onTranscript).toHaveBeenCalledWith({
      speaker: 'CANDIDATE',
      text: 'Thank you for having me.',
      isFinal: false,
    });

    ws.simulateMessage({ serverContent: { turnComplete: true } });
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
  });

  it('stops playback at once when the candidate interrupts', async () => {
    const { callbacks, ws } = await connectReady();

    ws.simulateMessage({ serverContent: { interrupted: true } });

    expect(mockPlaybackQueue.stop).toHaveBeenCalled();
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
  });

  it('sends a text cue into the live session', async () => {
    const { adapter, ws } = await connectReady();
    ws.sentMessages = [];

    adapter.sendText('[the candidate is thinking; offer brief encouragement]');

    expect(ws.sent()).toEqual([
      {
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: '[the candidate is thinking; offer brief encouragement]' }] }],
          turnComplete: true,
        },
      },
    ]);
  });

  it('sends mic audio from AudioWorklet while unmuted and nothing while muted', async () => {
    const { adapter, callbacks, ws } = await connectReady();
    const workletNode = MockAudioWorkletNode.instances[0];
    expect(MockAudioContext.instances[1].audioWorklet.addModule).toHaveBeenCalledTimes(1);
    expect(workletNode?.name).toBe('pcm-capture-processor');

    const frame = new Int16Array([0, 16384]).buffer;
    ws.sentMessages = [];

    workletNode.port.onmessage?.({ data: frame });
    expect(ws.sent()[0].realtimeInput.audio.mimeType).toBe('audio/pcm;rate=16000');

    adapter.setMuted(true);
    expect(micTrack.enabled).toBe(false);
    expect(ws.sent().at(-1)).toEqual({ realtimeInput: { audioStreamEnd: true } });
    ws.sentMessages = [];
    workletNode.port.onmessage?.({ data: frame });
    expect(ws.sentMessages).toHaveLength(0);
    expect(callbacks.onAudioLevel).toHaveBeenLastCalledWith(0);

    adapter.setMuted(false);
    expect(micTrack.enabled).toBe(true);
  });

  it('aborts mic setup safely if disconnected while AudioWorklet module is loading', async () => {
    let resolveModule: () => void = () => {};
    const addModuleSpy = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveModule = resolve;
        })
    );
    vi.stubGlobal(
      'AudioContext',
      class extends MockAudioContext {
        override audioWorklet = { addModule: addModuleSpy };
      }
    );

    const adapter = new GeminiLiveVoiceAdapter();
    await adapter.connect('session-abort', makeCallbacks());
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();

    ws.simulateMessage({ setupComplete: {} });
    expect(addModuleSpy).toHaveBeenCalledTimes(1);

    adapter.disconnect();
    resolveModule();
    await Promise.resolve();

    expect(MockAudioWorkletNode.instances).toHaveLength(0);
  });

  it('emits ERROR when loading the AudioWorklet module fails', async () => {
    const adapter = new GeminiLiveVoiceAdapter();
    const callbacks = makeCallbacks();
    await adapter.connect('session-worklet-fail', callbacks);
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();

    vi.stubGlobal(
      'AudioContext',
      class extends MockAudioContext {
        override audioWorklet = { addModule: vi.fn().mockRejectedValue(new Error('Worklet load failed')) };
      }
    );

    ws.simulateMessage({ setupComplete: {} });
    await vi.waitFor(() => expect(callbacks.onError).toHaveBeenCalledWith('Worklet load failed'));
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('ERROR');
  });

  it('releases the mic, playback and stored handle on disconnect', async () => {
    const { adapter, callbacks, ws } = await connectReady();
    const workletNode = MockAudioWorkletNode.instances[0];
    ws.simulateMessage({ sessionResumptionUpdate: { newHandle: 'handle-123', resumable: true } });
    expect(sessionStorage.getItem('gemini_resumption_session-1')).toBe('handle-123');

    adapter.disconnect();

    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('IDLE');
    expect(workletNode.disconnect).toHaveBeenCalled();
    expect(workletNode.port.onmessage).toBeNull();
    expect(micTrack.stop).toHaveBeenCalled();
    expect(mockPlaybackQueue.stop).toHaveBeenCalled();
    expect(ws.readyState).toBe(3);
    expect(sessionStorage.getItem('gemini_resumption_session-1')).toBeNull();
  });

  it('opens nothing when disconnected while waiting for the microphone', async () => {
    let grantMic: (stream: typeof micStream) => void = () => {};
    getUserMedia.mockReturnValue(
      new Promise((resolve) => {
        grantMic = resolve;
      })
    );
    const adapter = new GeminiLiveVoiceAdapter();
    const connecting = adapter.connect('session-1', makeCallbacks());
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled());

    adapter.disconnect();
    grantMic(micStream);
    await connecting;

    expect(MockWebSocket.instances).toHaveLength(0);
    expect(micTrack.stop).toHaveBeenCalled();
  });

  it('fails with ERROR when the voice token cannot be fetched', async () => {
    vi.mocked(getVoiceToken).mockRejectedValue(new Error('Token network error'));
    const callbacks = makeCallbacks();

    await new GeminiLiveVoiceAdapter().connect('session-fail', callbacks);

    expect(callbacks.onError).toHaveBeenCalledWith('Token network error');
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('ERROR');
  });

  it('surfaces the server 429 rate-limit message when voice token is rate-limited', async () => {
    const { AxiosError } = await import('axios');
    const rateLimitErr = new AxiosError(
      'Request failed with status code 429',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: {},
        config: {} as any,
        data: {
          success: false,
          message: 'Too many voice session requests. Please wait before starting another interview.',
        },
      }
    );
    vi.mocked(getVoiceToken).mockRejectedValueOnce(rateLimitErr);
    const callbacks = makeCallbacks();

    await new GeminiLiveVoiceAdapter().connect('session-rate-limit', callbacks);

    expect(callbacks.onError).toHaveBeenCalledWith(
      'Too many voice session requests. Please wait before starting another interview.'
    );
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('ERROR');
  });

  describe('session resumption', () => {
    it('resumes with the stored handle on GoAway, emits RECONNECTING, and returns to LISTENING', async () => {
      vi.mocked(getVoiceToken).mockResolvedValueOnce('token-first').mockResolvedValueOnce('token-second');
      const { callbacks, ws: ws1 } = await connectReady('session-goaway');
      ws1.simulateMessage({ sessionResumptionUpdate: { newHandle: 'handle-abc', resumable: true } });

      ws1.simulateMessage({ goAway: {} });

      expect(callbacks.onStateChange).toHaveBeenCalledWith('RECONNECTING');

      await vi.waitFor(() => expect(MockWebSocket.instances).toHaveLength(2));
      const ws2 = MockWebSocket.instances[1];
      expect(ws2.url).toContain('access_token=token-second');
      ws2.simulateOpen();
      expect(ws2.sent()[0].setup.sessionResumption).toEqual({ handle: 'handle-abc' });
      expect(vi.mocked(callbacks.onStateChange).mock.calls.filter(([s]) => s === 'IDLE')).toHaveLength(1);

      ws2.simulateMessage({ setupComplete: {} });
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
    });

    it('resumes after a page reload with the handle from sessionStorage', async () => {
      sessionStorage.setItem('gemini_resumption_session-reload', 'stored-handle');

      const adapter = new GeminiLiveVoiceAdapter();
      await adapter.connect('session-reload', makeCallbacks());
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      expect(ws.sent()[0].setup.sessionResumption).toEqual({ handle: 'stored-handle' });
    });

    it('ignores a handle unless resumable is explicitly true', async () => {
      const { ws } = await connectReady();

      ws.simulateMessage({ sessionResumptionUpdate: { newHandle: 'not-yet', resumable: false } });
      expect(sessionStorage.getItem('gemini_resumption_session-1')).toBeNull();

      ws.simulateMessage({ sessionResumptionUpdate: { newHandle: 'missing-flag' } });
      expect(sessionStorage.getItem('gemini_resumption_session-1')).toBeNull();
    });

    it('fails instead of reconnecting when the socket drops without a handle', async () => {
      const { callbacks, ws } = await connectReady();

      ws.close();

      expect(MockWebSocket.instances).toHaveLength(1);
      expect(callbacks.onError).toHaveBeenCalledWith('Gemini Live WebSocket disconnected unexpectedly');
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('ERROR');
    });

    it('does not retry when the microphone is denied during a resume', async () => {
      sessionStorage.setItem('gemini_resumption_session-1', 'stored-handle');
      getUserMedia.mockRejectedValue(new Error('Permission denied'));
      const callbacks = makeCallbacks();

      await new GeminiLiveVoiceAdapter().connect('session-1', callbacks);

      expect(getVoiceToken).toHaveBeenCalledTimes(1);
      expect(callbacks.onError).toHaveBeenCalledWith('Permission denied');
    });

    it('waits before retrying and gives up after 3 failed reconnects', async () => {
      const { callbacks, ws } = await connectReady();
      ws.simulateMessage({ sessionResumptionUpdate: { newHandle: 'handle-abc', resumable: true } });

      vi.useFakeTimers();
      ws.close();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('RECONNECTING');
      expect(MockWebSocket.instances).toHaveLength(1);

      for (let attempt = 2; attempt <= 4; attempt++) {
        await vi.advanceTimersByTimeAsync(2500);
        expect(MockWebSocket.instances).toHaveLength(attempt);
        MockWebSocket.instances[attempt - 1].close();
      }

      expect(MockWebSocket.instances).toHaveLength(4);
      expect(callbacks.onError).toHaveBeenCalledWith('Reconnection failed after 3 attempts');
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('ERROR');
    });

    it('recovers if token fetch fails while offline and succeeds when network returns', async () => {
      vi.mocked(getVoiceToken)
        .mockResolvedValueOnce('token-initial')
        .mockRejectedValueOnce(new Error('Network offline'))
        .mockResolvedValueOnce('token-recovered');

      const { callbacks, ws } = await connectReady();
      ws.simulateMessage({ sessionResumptionUpdate: { newHandle: 'handle-offline', resumable: true } });

      vi.useFakeTimers();
      ws.close();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('RECONNECTING');

      // Attempt 1 fails because network is still offline -> stays RECONNECTING
      await vi.advanceTimersByTimeAsync(2500);
      expect(MockWebSocket.instances).toHaveLength(1);
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('RECONNECTING');

      // Attempt 2 succeeds after network returns
      await vi.advanceTimersByTimeAsync(2500);
      expect(MockWebSocket.instances).toHaveLength(2);
      const ws2 = MockWebSocket.instances[1];
      expect(ws2.url).toContain('access_token=token-recovered');
      ws2.simulateOpen();
      ws2.simulateMessage({ setupComplete: {} });
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
    });

    it('cancels any pending reconnect timer on disconnect', async () => {
      const { adapter, callbacks, ws } = await connectReady();
      ws.simulateMessage({ sessionResumptionUpdate: { newHandle: 'handle-abc', resumable: true } });

      vi.useFakeTimers();
      ws.close();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('RECONNECTING');

      adapter.disconnect();
      await vi.advanceTimersByTimeAsync(5000);

      expect(MockWebSocket.instances).toHaveLength(1);
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('IDLE');
    });
  });

  describe('preferred microphone device selection (VI-4, #143)', () => {
    it('passes preferred deviceId to getUserMedia when saved in sessionStorage', async () => {
      setPreferredMicId('mic-device-abc');
      const adapter = new GeminiLiveVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('session-mic-1', callbacks);

      expect(getUserMedia).toHaveBeenCalledWith({
        audio: expect.objectContaining({
          deviceId: { exact: 'mic-device-abc' },
        }),
      });
    });

    it('falls back to default microphone if preferred device triggers OverconstrainedError', async () => {
      setPreferredMicId('disconnected-mic');
      getUserMedia.mockRejectedValueOnce(new DOMException('Device not found', 'OverconstrainedError'));

      const adapter = new GeminiLiveVoiceAdapter();
      const callbacks = makeCallbacks();
      await adapter.connect('session-mic-2', callbacks);

      expect(getUserMedia).toHaveBeenCalledTimes(2);
      expect(getUserMedia).toHaveBeenNthCalledWith(1, {
        audio: expect.objectContaining({
          deviceId: { exact: 'disconnected-mic' },
        }),
      });
      expect(getUserMedia).toHaveBeenNthCalledWith(2, {
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    });
  });

  describe('transcript accumulation', () => {
    it('combines streamed chunks into one final turn when chunk and turnComplete arrive together', async () => {
      const { callbacks, ws } = await connectReady();

      ws.simulateMessage({ serverContent: { outputTranscription: { text: 'Tell me about ' } } });
      ws.simulateMessage({
        serverContent: {
          outputTranscription: { text: 'your Redis cache.' },
          turnComplete: true,
        },
      });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        { speaker: 'AI', text: 'Tell me about your Redis cache.', isFinal: true },
      ]);
    });

    it('flushes the interrupted AI turn cleanly before collecting candidate response', async () => {
      const { callbacks, ws } = await connectReady();

      ws.simulateMessage({ serverContent: { outputTranscription: { text: 'Can you explain how...' } } });
      ws.simulateMessage({ serverContent: { interrupted: true } });
      ws.simulateMessage({ serverContent: { inputTranscription: { text: 'Sure, it uses B-trees.' } } });
      ws.simulateMessage({ serverContent: { turnComplete: true } });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        { speaker: 'AI', text: 'Can you explain how...', isFinal: true },
        { speaker: 'CANDIDATE', text: 'Sure, it uses B-trees.', isFinal: true },
      ]);
    });

    it('flushes the previous speaker turn cleanly on speaker change', async () => {
      const { callbacks, ws } = await connectReady();

      ws.simulateMessage({ serverContent: { outputTranscription: { text: 'First question?' } } });
      ws.simulateMessage({ serverContent: { turnComplete: true } });
      ws.simulateMessage({ serverContent: { inputTranscription: { text: 'My first ' } } });
      ws.simulateMessage({ serverContent: { inputTranscription: { text: 'answer.' } } });
      ws.simulateMessage({ serverContent: { outputTranscription: { text: 'Follow-up question?' } } });
      ws.simulateMessage({ serverContent: { turnComplete: true } });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        { speaker: 'AI', text: 'First question?', isFinal: true },
        { speaker: 'CANDIDATE', text: 'My first answer.', isFinal: true },
        { speaker: 'AI', text: 'Follow-up question?', isFinal: true },
      ]);
    });

    it('flushes a pending spoken turn once on disconnect', async () => {
      const { adapter, callbacks, ws } = await connectReady();

      ws.simulateMessage({ serverContent: { inputTranscription: { text: 'Closing thoughts.' } } });

      adapter.disconnect();
      adapter.disconnect();

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([{ speaker: 'CANDIDATE', text: 'Closing thoughts.', isFinal: true }]);
    });
  });

  describe('interviewer response latency measurement (FX-6, VI-7, #334, NFR-01)', () => {
    const makePcmFrame = (amplitude: number) => new Int16Array([amplitude, -amplitude, amplitude, -amplitude]).buffer;

    it('computes normalized RMS for empty, silent, and speech PCM16 frames', () => {
      expect(pcm16Rms(new ArrayBuffer(0))).toBe(0);
      expect(pcm16Rms(makePcmFrame(0))).toBe(0);
      expect(pcm16Rms(makePcmFrame(200))).toBeLessThan(SPEECH_RMS_THRESHOLD);
      expect(pcm16Rms(makePcmFrame(4000))).toBeGreaterThanOrEqual(SPEECH_RMS_THRESHOLD);
    });

    it('times from last mic speech frame to first AI audio chunk even when silence and late inputTranscription follow', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      const { callbacks, ws } = await connectReady();
      const workletNode = MockAudioWorkletNode.instances[0];
      expect(workletNode).toBeDefined();

      // Candidate finishes speaking at t = 10000
      workletNode.port.onmessage?.({ data: makePcmFrame(4000) } as MessageEvent<ArrayBuffer>);

      // Trailing silent / ambient frames while VAD waits must not reset the timer
      vi.setSystemTime(11000);
      workletNode.port.onmessage?.({ data: makePcmFrame(150) } as MessageEvent<ArrayBuffer>);

      // Late inputTranscription arrives at t = 12300 (2300ms after speech ended)
      vi.setSystemTime(12300);
      ws.simulateMessage({ serverContent: { inputTranscription: { text: 'I built a distributed cache.' } } });

      // AI starts responding at t = 12450 -> true latency is 12450 - 10000 = 2450ms (not 150ms)
      vi.setSystemTime(12450);
      ws.simulateMessage({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { data: 'AAA=' } }],
          },
          outputTranscription: { text: 'How did you handle invalidation?' },
        },
      });

      ws.simulateMessage({ serverContent: { turnComplete: true } });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        {
          speaker: 'CANDIDATE',
          text: 'I built a distributed cache.',
          isFinal: true,
        },
        {
          speaker: 'AI',
          text: 'How did you handle invalidation?',
          isFinal: true,
          latencyMs: 2450,
        },
      ]);
    });

    it('updates speech-end timestamp when candidate resumes speaking after a mid-answer pause', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      const { callbacks, ws } = await connectReady();
      const workletNode = MockAudioWorkletNode.instances[0];

      // First part of answer at t = 10000
      workletNode.port.onmessage?.({ data: makePcmFrame(4000) } as MessageEvent<ArrayBuffer>);

      // 1.5s thinking pause (silent frames)
      vi.setSystemTime(11500);
      workletNode.port.onmessage?.({ data: makePcmFrame(0) } as MessageEvent<ArrayBuffer>);

      // Resumes speaking and finishes at t = 13000
      vi.setSystemTime(13000);
      workletNode.port.onmessage?.({ data: makePcmFrame(4000) } as MessageEvent<ArrayBuffer>);

      // AI replies at t = 15100 -> 15100 - 13000 = 2100ms
      vi.setSystemTime(15100);
      ws.simulateMessage({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] },
          outputTranscription: { text: 'Got it, tell me more.' },
          turnComplete: true,
        },
      });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        {
          speaker: 'AI',
          text: 'Got it, tell me more.',
          isFinal: true,
          latencyMs: 2100,
        },
      ]);
    });

    it('ignores speaker bleed while AI is speaking or draining playback, and clears timer on sendText', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      const { adapter, callbacks, ws } = await connectReady();
      const workletNode = MockAudioWorkletNode.instances[0];

      // AI starts speaking Q1
      ws.simulateMessage({
        serverContent: {
          outputTranscription: { text: 'First question?' },
          modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] },
        },
      });

      // Simulated speaker bleed during AI turn and while playback is draining
      vi.setSystemTime(11000);
      workletNode.port.onmessage?.({ data: makePcmFrame(4000) } as MessageEvent<ArrayBuffer>);
      ws.simulateMessage({ serverContent: { turnComplete: true } });

      vi.setSystemTime(12000);
      workletNode.port.onmessage?.({ data: makePcmFrame(4000) } as MessageEvent<ArrayBuffer>);

      // Playback finishes draining at t = 13000
      vi.setSystemTime(13000);
      mockPlaybackQueue.drain();

      // Candidate speaks at t = 14000, then silent prompt sendText resets timer at t = 15000
      vi.setSystemTime(14000);
      workletNode.port.onmessage?.({ data: makePcmFrame(4000) } as MessageEvent<ArrayBuffer>);
      vi.setSystemTime(15000);
      adapter.sendText('[the candidate is thinking; offer brief encouragement]');

      vi.setSystemTime(16500);
      ws.simulateMessage({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] },
          outputTranscription: { text: 'Take your time.' },
          turnComplete: true,
        },
      });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        { speaker: 'AI', text: 'First question?', isFinal: true },
        { speaker: 'AI', text: 'Take your time.', isFinal: true },
      ]);
    });

    it('leaves latencyMs null when only silent frames or inputTranscription arrived without speech', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(10000);
      const { callbacks, ws } = await connectReady();
      const workletNode = MockAudioWorkletNode.instances[0];

      workletNode.port.onmessage?.({ data: makePcmFrame(50) } as MessageEvent<ArrayBuffer>);
      vi.setSystemTime(10500);
      ws.simulateMessage({ serverContent: { inputTranscription: { text: 'Hello.' } } });

      vi.setSystemTime(10650);
      ws.simulateMessage({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] },
          outputTranscription: { text: 'Hello! I am your AI interviewer.' },
          turnComplete: true,
        },
      });

      const finals = vi
        .mocked(callbacks.onTranscript)
        .mock.calls.map(([evt]) => evt)
        .filter((evt) => evt.isFinal);

      expect(finals).toEqual([
        { speaker: 'CANDIDATE', text: 'Hello.', isFinal: true },
        {
          speaker: 'AI',
          text: 'Hello! I am your AI interviewer.',
          isFinal: true,
        },
      ]);
    });
  });

  describe('playback drain before LISTENING (Issue #296)', () => {
    it('flushes the AI turn on turnComplete but waits for PlaybackQueue to drain before emitting LISTENING', async () => {
      const { callbacks, ws } = await connectReady();
      vi.mocked(callbacks.onStateChange).mockClear();

      ws.simulateMessage({
        serverContent: {
          outputTranscription: { text: 'Explain how B-trees work in Postgres.' },
          modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQID' } }] },
        },
      });
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('AI_SPEAKING');
      expect(mockPlaybackQueue.pendingCount).toBe(1);

      // Gemini finished generating, but audio is still playing in PlaybackQueue.
      ws.simulateMessage({ serverContent: { turnComplete: true } });

      // Transcript must flush immediately, while state remains AI_SPEAKING.
      expect(callbacks.onTranscript).toHaveBeenCalledWith({
        speaker: 'AI',
        text: 'Explain how B-trees work in Postgres.',
        isFinal: true,
      });
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('AI_SPEAKING');
      expect(callbacks.onStateChange).not.toHaveBeenCalledWith('LISTENING');

      // Once PlaybackQueue finishes playing the last buffer, adapter transitions to LISTENING.
      mockPlaybackQueue.drain();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
    });

    it('does not switch to LISTENING on mid-turn drain, and switches immediately if already drained on turnComplete', async () => {
      const { callbacks, ws } = await connectReady();
      vi.mocked(callbacks.onStateChange).mockClear();

      ws.simulateMessage({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQID' } }] },
        },
      });
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('AI_SPEAKING');

      // Brief network stall drains playback before turnComplete arrives: must stay AI_SPEAKING.
      mockPlaybackQueue.drain();
      expect(callbacks.onStateChange).not.toHaveBeenCalledWith('LISTENING');

      // Now turnComplete arrives with pendingCount === 0: switches to LISTENING right away.
      ws.simulateMessage({ serverContent: { turnComplete: true } });
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
    });

    it('switches to LISTENING immediately when candidate interrupts while audio is still queued', async () => {
      const { callbacks, ws } = await connectReady();
      vi.mocked(callbacks.onStateChange).mockClear();

      ws.simulateMessage({
        serverContent: {
          outputTranscription: { text: 'Let me ask you about...' },
          modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQID' } }] },
        },
      });
      ws.simulateMessage({ serverContent: { turnComplete: true } });
      expect(callbacks.onStateChange).not.toHaveBeenCalledWith('LISTENING');

      // Candidate barges in before playback finishes.
      ws.simulateMessage({ serverContent: { interrupted: true } });
      expect(mockPlaybackQueue.stop).toHaveBeenCalled();
      expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
    });
  });

  describe('pause when hidden and mic track muting (FX-2, #330)', () => {
    it('stops sending mic frames, disables mic track, flushes Gemini VAD, and suspends playback while paused; resumes on return', async () => {
      const { adapter, callbacks, ws } = await connectReady();
      const audioOutCtx = MockAudioContext.instances[0];
      const workletNode = MockAudioWorkletNode.instances[0];
      const frame = new Int16Array([0, 16384]).buffer;

      ws.sentMessages = [];
      adapter.setPaused(true);

      expect(micTrack.enabled).toBe(false);
      expect(audioOutCtx.suspend).toHaveBeenCalledTimes(1);
      expect(ws.sent()).toEqual([{ realtimeInput: { audioStreamEnd: true } }]);
      expect(callbacks.onAudioLevel).toHaveBeenLastCalledWith(0);

      // Frames produced while hidden are never sent to Gemini Live.
      ws.sentMessages = [];
      workletNode.port.onmessage?.({ data: frame });
      expect(ws.sentMessages).toHaveLength(0);

      // Returning to visible resumes playback, re-enables track, and resumes audio streaming for VAD.
      adapter.setPaused(false);
      expect(micTrack.enabled).toBe(true);
      expect(audioOutCtx.resume).toHaveBeenCalledTimes(1);

      workletNode.port.onmessage?.({ data: frame });
      expect(ws.sent()).toHaveLength(1);
      expect(ws.sent()[0].realtimeInput.audio.mimeType).toBe('audio/pcm;rate=16000');
    });

    it('keeps mic muted when resuming from pause if user manually muted beforehand', async () => {
      const { adapter, ws } = await connectReady();
      const audioOutCtx = MockAudioContext.instances[0];
      const workletNode = MockAudioWorkletNode.instances[0];
      const frame = new Int16Array([0, 16384]).buffer;

      adapter.setMuted(true);
      ws.sentMessages = [];

      adapter.setPaused(true);
      expect(micTrack.enabled).toBe(false);
      // Already muted, so no duplicate audioStreamEnd needs to be sent.
      expect(ws.sentMessages).toHaveLength(0);
      expect(audioOutCtx.suspend).toHaveBeenCalledTimes(1);

      adapter.setPaused(false);
      expect(audioOutCtx.resume).toHaveBeenCalledTimes(1);
      // Manual mute remains active.
      expect(micTrack.enabled).toBe(false);

      workletNode.port.onmessage?.({ data: frame });
      expect(ws.sentMessages).toHaveLength(0);
    });
  });

  describe('lifecycle, audio-worklet failure, sendText guard, and suspended AudioContext edges', () => {
    it('warns and ignores sendText when WebSocket is not open, and fails if AudioWorklet addModule rejects', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const adapter = new GeminiLiveVoiceAdapter();
      adapter.sendText('not connected yet');
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('WebSocket is not open'));

      const OrigAudioCtx = MockAudioContext;
      class FailingWorkletAudioContext extends OrigAudioCtx {
        override audioWorklet = {
          addModule: vi.fn().mockRejectedValue(new Error('Worklet 404')),
        };
      }
      vi.stubGlobal('AudioContext', FailingWorkletAudioContext);

      const adapter2 = new GeminiLiveVoiceAdapter();
      const callbacks2 = makeCallbacks();
      const connectPromise = adapter2.connect('s-worklet-fail', callbacks2);
      await vi.waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
      const ws2 = MockWebSocket.instances[0];
      ws2.simulateOpen();
      ws2.simulateMessage({ setupComplete: {} });
      await connectPromise;

      await vi.waitFor(() =>
        expect(callbacks2.onError).toHaveBeenCalledWith('Worklet 404')
      );
      expect(callbacks2.onStateChange).toHaveBeenLastCalledWith('ERROR');
    });

    it('suspends running AudioContext if paused before connect finishes and resumes suspended AudioContext on connect', async () => {
      // Case 1: connect while already paused via setPaused(true) after connect starts
      let resolveToken!: (t: string) => void;
      vi.mocked(getVoiceToken).mockImplementationOnce(
        () => new Promise<string>((resolve) => { resolveToken = resolve; })
      );
      const adapter1 = new GeminiLiveVoiceAdapter();
      const callbacks1 = makeCallbacks();
      const p1 = adapter1.connect('s-paused-connect', callbacks1);
      adapter1.setPaused(true);
      // Duplicate setPaused(true) is a no-op
      adapter1.setPaused(true);
      resolveToken('tok-paused');
      await vi.waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
      const ws1 = MockWebSocket.instances[0];
      ws1.simulateOpen();
      ws1.simulateMessage({ setupComplete: {} });
      await p1;

      expect(MockAudioContext.instances[0].suspend).toHaveBeenCalled();

      // Case 2: AudioContext starts suspended and is resumed on normal connect
      const OrigAudioCtx = MockAudioContext;
      class SuspendedAudioContext extends OrigAudioCtx {
        override state: 'running' | 'suspended' = 'suspended';
      }
      vi.stubGlobal('AudioContext', SuspendedAudioContext);
      const adapter2 = new GeminiLiveVoiceAdapter();
      const callbacks2 = makeCallbacks();
      const p2 = adapter2.connect('s-suspended-ctx', callbacks2);
      await vi.waitFor(() => expect(MockWebSocket.instances).toHaveLength(2));
      const ws2 = MockWebSocket.instances[1];
      ws2.simulateOpen();
      ws2.simulateMessage({ setupComplete: {} });
      await p2;

      expect(MockAudioContext.instances[MockAudioContext.instances.length - 2].resume).toHaveBeenCalled();
    });
  });
});
