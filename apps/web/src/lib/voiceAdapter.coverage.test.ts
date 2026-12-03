import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserWebSpeechVoiceAdapter, type VoiceAdapterCallbacks } from './voiceAdapter';

class MockSpeechRecognition {
  continuous = false;
  interimResults = false;
  lang = '';
  onresult: unknown = null;
  onerror: unknown = null;
  onend: unknown = null;
  start = vi.fn();
  stop = vi.fn();
}

class MockUtterance {
  text: string;
  rate = 1;
  pitch = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

class MockAudioContext {
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
  createAnalyser = vi.fn(() => ({ fftSize: 256, frequencyBinCount: 16, getByteFrequencyData: vi.fn() }));
  close = vi.fn().mockResolvedValue(undefined);
}

const micTrack = { stop: vi.fn(), enabled: true };
const micStream = { getTracks: () => [micTrack], getAudioTracks: () => [micTrack] };

function makeCallbacks(): VoiceAdapterCallbacks {
  return { onStateChange: vi.fn(), onTranscript: vi.fn(), onAudioLevel: vi.fn(), onError: vi.fn() };
}

function makeSynth(withGetVoices = true) {
  return {
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    speak: vi.fn((utterance: MockUtterance) => utterance.onend?.()),
    ...(withGetVoices ? { getVoices: vi.fn(() => [{ name: 'English Voice' }]) } : {}),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

function setSynth(value: unknown) {
  Object.defineProperty(window, 'speechSynthesis', { value, configurable: true, writable: true });
}

describe('BrowserWebSpeechVoiceAdapter (coverage)', () => {
  const originalSynth = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');

  beforeEach(() => {
    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn().mockResolvedValue(micStream) },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalSynth) {
      Object.defineProperty(window, 'speechSynthesis', originalSynth);
    } else {
      Reflect.deleteProperty(window, 'speechSynthesis');
    }
  });

  it('holds a question paused before it starts and speaks it once resumed', async () => {
    const synth = makeSynth();
    setSynth(synth);
    const adapter = new BrowserWebSpeechVoiceAdapter();
    await adapter.connect('s1', makeCallbacks());

    const speaking = adapter.speakAiQuestion('Tell me about yourself.');
    adapter.setPaused(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(synth.speak).not.toHaveBeenCalled();

    adapter.setPaused(false);
    await speaking;
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect((synth.speak.mock.calls[0][0] as MockUtterance).text).toBe('Tell me about yourself.');
  });

  it('drops a paused question if the session disconnects before resuming', async () => {
    const synth = makeSynth();
    setSynth(synth);
    const callbacks = makeCallbacks();
    const adapter = new BrowserWebSpeechVoiceAdapter();
    await adapter.connect('s1', callbacks);

    const speaking = adapter.speakAiQuestion('Why this role?');
    adapter.setPaused(true);
    await Promise.resolve();
    adapter.disconnect();
    await speaking;

    expect(synth.speak).not.toHaveBeenCalled();
    expect(callbacks.onStateChange).not.toHaveBeenCalledWith('LISTENING');
  });

  it('speaks straight away when the browser cannot list voices', async () => {
    const synth = makeSynth(false);
    setSynth(synth);
    const callbacks = makeCallbacks();
    const adapter = new BrowserWebSpeechVoiceAdapter();
    await adapter.connect('s1', callbacks);

    await adapter.speakAiQuestion('Walk me through a project.');
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).not.toHaveBeenCalled();
    adapter.disconnect();
  });

  it('releases the microphone on disconnect even if closing the audio context fails', async () => {
    setSynth(makeSynth());
    const close = vi.fn().mockRejectedValue(new Error('already closed'));
    vi.stubGlobal(
      'AudioContext',
      class extends MockAudioContext {
        close = close;
      },
    );
    micTrack.stop.mockClear();
    const adapter = new BrowserWebSpeechVoiceAdapter();
    await adapter.connect('s1', makeCallbacks());

    adapter.disconnect();
    await Promise.resolve();
    expect(close).toHaveBeenCalled();
    expect(micTrack.stop).toHaveBeenCalled();
  });
});
