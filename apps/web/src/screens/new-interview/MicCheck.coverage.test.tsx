import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MicCheck } from './MicCheck';

const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] };
const contexts: Array<{ resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; state: string }> = [];
let contextState = 'running';

class MockAudioContext {
  state = contextState;
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn(() => Promise.reject(new Error('already closed')));
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
  createAnalyser = vi.fn(() => ({
    fftSize: 256,
    smoothingTimeConstant: 0.4,
    frequencyBinCount: 16,
    getByteFrequencyData: vi.fn(),
  }));
  constructor() {
    contexts.push(this);
  }
}

function setMediaDevices(value: unknown) {
  Object.defineProperty(navigator, 'mediaDevices', { value, configurable: true });
}

async function clickTest() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Test Microphone' }));
  });
}

describe('MicCheck (coverage)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    contexts.length = 0;
    contextState = 'running';
    track.stop.mockClear();
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('explains when the browser cannot capture audio', async () => {
    setMediaDevices({ enumerateDevices: vi.fn().mockResolvedValue([]) });
    render(<MicCheck />);
    await clickTest();
    expect(screen.getByText('Audio input is not supported in this browser environment.')).toBeInTheDocument();
    expect(contexts).toHaveLength(0);
  });

  it('resumes a suspended audio context and stops cleanly even if closing it fails', async () => {
    contextState = 'suspended';
    setMediaDevices({
      getUserMedia: vi.fn().mockResolvedValue(stream),
      enumerateDevices: vi.fn().mockResolvedValue([{ deviceId: 'mic-1', kind: 'audioinput', label: 'Desk mic' }]),
    });
    render(<MicCheck />);
    await clickTest();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].resume).toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop Test' }));
    });
    expect(contexts[0].close).toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Test Microphone' })).toBeInTheDocument();
  });

  it('releases the microphone and opens no audio context if closed while devices load', async () => {
    let finishEnumerate: (devices: unknown[]) => void = () => {};
    const enumerateDevices = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockReturnValueOnce(new Promise((resolve) => (finishEnumerate = resolve)));
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream), enumerateDevices });

    const view = render(<MicCheck />);
    await clickTest();
    expect(enumerateDevices).toHaveBeenCalledTimes(2);

    view.unmount();
    track.stop.mockClear();
    await act(async () => finishEnumerate([]));

    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(contexts).toHaveLength(0);
  });
});
