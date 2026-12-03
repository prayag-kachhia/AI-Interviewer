import { afterEach, describe, expect, it, vi } from 'vitest';
import { canUseWebGL } from './VoiceOrb';

describe('canUseWebGL (coverage)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is true when a WebGL context can be created', () => {
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
    expect(canUseWebGL()).toBe(true);
  });

  it('is false when creating the context throws', () => {
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('GPU blocklisted');
    });
    expect(canUseWebGL()).toBe(false);
  });
});
