import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GeminiLiveVoiceAdapter } from './geminiLiveAdapter';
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

describe('GeminiLiveVoiceAdapter (coverage)', () => {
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
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    getUserMedia.mockResolvedValue(micStream);
    vi.mocked(getVoiceToken).mockResolvedValue('test-token-123');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps what the candidate said when they interrupt the interviewer', async () => {
    const { callbacks, ws } = await connectReady();
    ws.simulateMessage({
      serverContent: { interrupted: true, inputTranscription: { text: 'Sorry, can I add something?' } },
    });
    expect(mockPlaybackQueue.stop).toHaveBeenCalled();
    expect(callbacks.onTranscript).toHaveBeenCalledWith(
      expect.objectContaining({ speaker: 'CANDIDATE', text: 'Sorry, can I add something?' }),
    );
    expect(callbacks.onStateChange).toHaveBeenLastCalledWith('LISTENING');
  });

  it('fails with an error when the socket errors before the session can be resumed', async () => {
    const { callbacks, ws } = await connectReady();
    ws.onerror?.();
    expect(callbacks.onStateChange).toHaveBeenCalledWith('ERROR');
    expect(callbacks.onError).toHaveBeenCalledWith('Gemini Live WebSocket connection failed');
  });

  it('pauses and resumes playback even when the audio context rejects', async () => {
    const { adapter, callbacks } = await connectReady();
    const outCtx = MockAudioContext.instances[0];
    outCtx.suspend = vi.fn().mockRejectedValue(new Error('no suspend'));
    outCtx.resume = vi.fn().mockRejectedValue(new Error('no resume'));

    adapter.setPaused(true);
    expect(callbacks.onAudioLevel).toHaveBeenCalledWith(0);
    expect(outCtx.suspend).toHaveBeenCalled();

    adapter.setPaused(false);
    expect(outCtx.resume).toHaveBeenCalled();
    await Promise.resolve();
    expect(callbacks.onError).not.toHaveBeenCalled();
    adapter.disconnect();
  });
});
