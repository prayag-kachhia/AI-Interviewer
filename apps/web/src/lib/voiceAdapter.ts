import type { InterviewVoiceState, TurnSpeaker } from '../types';
import { getPreferredMicId } from './audio';

/**
 * Contract for short-lived voice session tokens.
 * Never store or return permanent provider API keys here — only ephemeral session tokens.
 */
export interface VoiceSessionToken {
  token: string;
  provider: string;
  expiresAt?: string;
  endpointUrl?: string;
}

export interface VoiceTranscriptEvent {
  speaker: TurnSpeaker;
  text: string;
  isFinal: boolean;
  latencyMs?: number | null;
}

export interface VoiceAdapterCallbacks {
  onStateChange: (state: InterviewVoiceState) => void;
  onTranscript: (event: VoiceTranscriptEvent) => void;
  onAudioLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

/**
 * Clean abstraction isolating (InterviewRoom) from specific voice provider SDKs.
 */

export interface VoiceSessionAdapter {
  readonly providerLabel: string;
  readonly isExternalProvider: boolean;
  readonly isSpeechRecognitionSupported: boolean;
  connect(sessionId: string, callbacks: VoiceAdapterCallbacks, token?: VoiceSessionToken): Promise<void>;
  setMuted(muted: boolean): void;
  setPaused?(paused: boolean): void;
  sendText(text: string): void;
  disconnect(): void;
}

const SILENCE_AUTO_SUBMIT_MS = 5000;
const VOICES_WAIT_MS = 250;

/**
 * Browser Web Speech API + Web Audio microphone adapter implementing `VoiceSessionAdapter`.
 * Used when no external token is configured so the spoken audio flow
 * (AI speech synthesis -> candidate microphone speech recognition -> transcript turn event)
 * runs natively in the browser without exposing any external API keys.
 */
export class BrowserWebSpeechVoiceAdapter implements VoiceSessionAdapter {
  public readonly providerLabel = 'Browser Web Speech Audio';
  public readonly isExternalProvider = false;
  public readonly isSpeechRecognitionSupported: boolean;

  private callbacks: VoiceAdapterCallbacks | null = null;
  private recognition: any = null;
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelRafId: number | null = null;
  private isMuted = false;
  private isPaused = false;
  private isListeningActive = false;
  private isAiSpeaking = false;
  private isDisconnected = false;
  private hasEmittedPartial = false;
  private hasWarnedNoVoices = false;
  private accumulatedTranscript = '';
  private interimTranscript = '';
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private speechFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private speechFallbackStartedAt = 0;
  private speechFallbackRemainingMs = 0;
  private onSpeechFallbackComplete: (() => void) | null = null;
  private resumeWaiters: Array<() => void> = [];

  constructor() {
    const SpeechRecognitionCtor =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    this.isSpeechRecognitionSupported = Boolean(SpeechRecognitionCtor);
  }

  async connect(
    _sessionId: string,
    callbacks: VoiceAdapterCallbacks,
    _token?: VoiceSessionToken
  ): Promise<void> {
    this.callbacks = callbacks;
    this.isDisconnected = false;
    this.isPaused = false;
    this.isListeningActive = false;
    this.isAiSpeaking = false;
    this.hasWarnedNoVoices = false;
    this.clearPartialTranscript(false);
    this.callbacks.onStateChange('IDLE');

    // Trigger lazy browser voice list loading early so getVoices() is ready when speaking starts.
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices?.();
    }

    // Initialize microphone audio level meter if permitted by browser
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const preferredDeviceId = getPreferredMicId();
        let mediaStream: MediaStream;
        try {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: preferredDeviceId ? { deviceId: { exact: preferredDeviceId } } : true,
          });
        } catch (err) {
          if (preferredDeviceId && err instanceof DOMException && err.name === 'OverconstrainedError') {
            mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } else {
            throw err;
          }
        }
        this.mediaStream = mediaStream;
        this.updateMicTrackState();
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          this.audioContext = new AudioCtx();
          const source = this.audioContext.createMediaStreamSource(this.mediaStream);
          this.analyser = this.audioContext.createAnalyser();
          this.analyser.fftSize = 256;
          source.connect(this.analyser);
          this.startAudioLevelLoop();
        }
      } catch {
        this.callbacks.onError?.(
          'Microphone permission was denied or no microphone was detected. Please allow microphone access for spoken answers.'
        );
      }
    }

    // Initialize Web Speech API SpeechRecognition if supported
    const SpeechRecognitionCtor =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (SpeechRecognitionCtor) {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event: any) => {
        if (!this.isListeningActive || this.isMuted || this.isPaused || this.isAiSpeaking) return;

        let finalChunk = '';
        let interimChunk = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalChunk += res[0].transcript + ' ';
          } else {
            interimChunk += res[0].transcript;
          }
        }

        if (finalChunk.trim()) {
          this.accumulatedTranscript = `${this.accumulatedTranscript} ${finalChunk}`.trim();
        }
        this.interimTranscript = interimChunk.trim();

        const combined = `${this.accumulatedTranscript} ${this.interimTranscript}`.trim();
        if (combined) {
          this.hasEmittedPartial = true;
          this.callbacks?.onStateChange('CANDIDATE_SPEAKING');
          this.callbacks?.onTranscript({
            speaker: 'CANDIDATE',
            text: combined,
            isFinal: false,
          });

          // Reset pause timer (auto-finalize turn after 5s of silence while still listening; Done button submits sooner).
          this.scheduleSilenceSubmit();
        }
      };

      recognition.onerror = (event: any) => {
        // Any of these means no answer will ever be heard, so tell the candidate and let the
        // interview room open the typed-answer fallback. 'no-speech' and 'aborted' are normal
        // pauses and restarts, so they stay silent.
        const messages: Record<string, string> = {
          'not-allowed': 'Microphone permission was denied. Allow the microphone, or type your answers below.',
          'service-not-allowed':
            "This browser doesn't allow speech recognition. Use Chrome or Edge, or type your answers below.",
          network:
            "Speech recognition couldn't reach its service (common in Brave or offline). Use Chrome or Edge, or type your answers below.",
          'audio-capture': 'No microphone was found. Connect one, or type your answers below.',
          'language-not-supported': "Speech recognition doesn't support this language here. Type your answers below.",
        };
        const message = messages[event?.error];
        if (message) {
          this.callbacks?.onError?.(message);
        }
      };

      recognition.onend = () => {
        // Restart recognition automatically while still in listening mode
        if (this.isListeningActive && !this.isMuted && !this.isPaused && !this.isAiSpeaking) {
          try {
            recognition.start();
          } catch {
            // Ignore already-started state errors
          }
        }
      };

      this.recognition = recognition;
    }
  }

  async speakAiQuestion(text: string): Promise<void> {
    this.stopRecognitionInternal();
    this.clearPartialTranscript(true);
    this.isAiSpeaking = true;
    this.callbacks?.onStateChange('AI_SPEAKING');

    const canSpeak = await this.hasSpeakingVoices();
    if (this.isDisconnected) {
      this.isAiSpeaking = false;
      return;
    }

    if (this.isPaused) {
      await this.waitUntilResumed();
      if (this.isDisconnected || !this.isAiSpeaking) {
        this.isAiSpeaking = false;
        return;
      }
    }

    if (canSpeak) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          this.clearSpeechFallback();
          resolve();
        };

        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 1.02;
          utterance.pitch = 1.0;

          // Estimate realistic fallback duration in case browser TTS voices don't fire onend
          const wordCount = text.split(/\s+/).length;
          const fallbackMs = Math.min(12000, Math.max(2200, wordCount * 320));
          this.startSpeechFallback(fallbackMs, () => {
            window.speechSynthesis.cancel?.();
            finish();
          });

          utterance.onend = finish;
          utterance.onerror = finish;

          window.speechSynthesis.speak(utterance);
        } catch {
          finish();
        }
      });
    } else {
      this.warnNoVoicesOnce();
    }

    this.isAiSpeaking = false;
    if (this.isDisconnected) {
      return;
    }
    if (!this.isMuted && !this.isPaused) {
      await this.startListening();
    } else {
      this.callbacks?.onStateChange('IDLE');
    }
  }

  async startListening(preservePartial = false): Promise<void> {
    if (this.isDisconnected || this.isPaused) return;

    if (this.isAiSpeaking) {
      this.clearSpeechFallback();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      this.isAiSpeaking = false;
    }

    if (!preservePartial) {
      this.clearPartialTranscript(true);
    }
    this.isListeningActive = true;

    if (!this.isMuted && !this.isPaused && this.recognition) {
      try {
        this.recognition.start();
      } catch {
        // Ignore if already running
      }
    }

    const hasPartial = Boolean(this.accumulatedTranscript || this.interimTranscript);
    if (preservePartial && hasPartial) {
      this.scheduleSilenceSubmit();
      this.callbacks?.onStateChange('CANDIDATE_SPEAKING');
    } else {
      this.callbacks?.onStateChange('LISTENING');
    }
  }

  finishCandidateTurn(): void {
    const finalSpokenText = `${this.accumulatedTranscript} ${this.interimTranscript}`.trim();
    this.clearPartialTranscript(false);
    this.stopRecognitionInternal();

    if (finalSpokenText) {
      this.callbacks?.onStateChange('PROCESSING');
      this.callbacks?.onTranscript({
        speaker: 'CANDIDATE',
        text: finalSpokenText,
        isFinal: true,
      });
    } else {
      this.callbacks?.onStateChange('LISTENING');
    }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.updateMicTrackState();

    if (muted) {
      this.clearSilenceTimer();
      this.stopRecognitionInternal();
      this.callbacks?.onAudioLevel?.(0);
      if (!this.isAiSpeaking) {
        this.callbacks?.onStateChange('IDLE');
      }
    } else if (!this.isPaused && !this.isAiSpeaking && !this.isDisconnected) {
      void this.startListening(true);
    }
  }

  setPaused(paused: boolean): void {
    if (this.isPaused === paused || this.isDisconnected) return;
    this.isPaused = paused;
    this.updateMicTrackState();

    if (paused) {
      this.clearSilenceTimer();
      this.stopRecognitionInternal();
      this.callbacks?.onAudioLevel?.(0);
      if (this.isAiSpeaking) {
        this.pauseSpeechFallback();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.pause?.();
        }
      } else {
        this.callbacks?.onStateChange('IDLE');
      }
    } else {
      this.flushResumeWaiters();
      if (this.isAiSpeaking) {
        this.resumeSpeechFallback();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.resume?.();
        }
      } else if (!this.isMuted) {
        void this.startListening(true);
      }
    }
  }

  private updateMicTrackState(): void {
    const enabled = !this.isMuted && !this.isPaused;
    const tracks = this.mediaStream?.getAudioTracks?.() ?? this.mediaStream?.getTracks?.() ?? [];
    tracks.forEach((track) => {
      track.enabled = enabled;
    });
  }

  sendText(_text: string): void {
    // Browser Web Speech adapter does not process Live cues; no-op.
  }

  disconnect(): void {
    this.isDisconnected = true;
    this.isAiSpeaking = false;
    this.clearSpeechFallback();
    this.flushResumeWaiters();
    this.clearPartialTranscript(false);
    this.stopRecognitionInternal();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.levelRafId !== null) {
      cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }

  private scheduleSilenceSubmit(): void {
    this.clearSilenceTimer();
    this.silenceTimer = setTimeout(() => {
      if (this.isListeningActive && (this.accumulatedTranscript || this.interimTranscript)) {
        this.finishCandidateTurn();
      }
    }, SILENCE_AUTO_SUBMIT_MS);
  }

  private waitUntilResumed(): Promise<void> {
    if (!this.isPaused || this.isDisconnected) return Promise.resolve();
    return new Promise((resolve) => {
      this.resumeWaiters.push(resolve);
    });
  }

  private flushResumeWaiters(): void {
    const waiters = this.resumeWaiters;
    this.resumeWaiters = [];
    waiters.forEach((resolve) => resolve());
  }

  private startSpeechFallback(ms: number, onComplete: () => void): void {
    this.clearSpeechFallback();
    this.speechFallbackRemainingMs = ms;
    this.onSpeechFallbackComplete = onComplete;
    this.armSpeechFallbackTimer();
  }

  private armSpeechFallbackTimer(): void {
    if (!this.onSpeechFallbackComplete || this.speechFallbackTimer !== null) return;
    this.speechFallbackStartedAt = Date.now();
    this.speechFallbackTimer = setTimeout(() => {
      const cb = this.onSpeechFallbackComplete;
      this.clearSpeechFallback();
      cb?.();
    }, Math.max(0, this.speechFallbackRemainingMs));
  }

  private pauseSpeechFallback(): void {
    if (this.speechFallbackTimer === null) return;
    clearTimeout(this.speechFallbackTimer);
    this.speechFallbackTimer = null;
    const elapsed = Math.max(0, Date.now() - this.speechFallbackStartedAt);
    this.speechFallbackRemainingMs = Math.max(100, this.speechFallbackRemainingMs - elapsed);
  }

  private resumeSpeechFallback(): void {
    if (!this.onSpeechFallbackComplete || this.speechFallbackTimer !== null) return;
    this.armSpeechFallbackTimer();
  }

  private clearSpeechFallback(): void {
    if (this.speechFallbackTimer !== null) {
      clearTimeout(this.speechFallbackTimer);
      this.speechFallbackTimer = null;
    }
    this.speechFallbackStartedAt = 0;
    this.speechFallbackRemainingMs = 0;
    this.onSpeechFallbackComplete = null;
  }

  private clearSilenceTimer(): void {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  private clearPartialTranscript(notifyRoom: boolean): void {
    this.clearSilenceTimer();
    const hadPartial = this.hasEmittedPartial || Boolean(this.accumulatedTranscript || this.interimTranscript);
    this.accumulatedTranscript = '';
    this.interimTranscript = '';
    this.hasEmittedPartial = false;
    if (notifyRoom && hadPartial) {
      this.callbacks?.onTranscript({
        speaker: 'CANDIDATE',
        text: '',
        isFinal: false,
      });
    }
  }

  private async hasSpeakingVoices(): Promise<boolean> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const synth = window.speechSynthesis;
    if (typeof synth.getVoices !== 'function') {
      return true;
    }
    if (synth.getVoices().length > 0) {
      return true;
    }
    if (typeof synth.addEventListener !== 'function') {
      return false;
    }

    // Chrome sometimes returns [] briefly until voiceschanged fires on cold start.
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        synth.removeEventListener?.('voiceschanged', onVoicesChanged);
      };
      const onVoicesChanged = () => {
        if (settled) return;
        if (synth.getVoices().length > 0) {
          settled = true;
          cleanup();
          resolve(true);
        }
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(synth.getVoices().length > 0);
      }, VOICES_WAIT_MS);
      synth.addEventListener('voiceschanged', onVoicesChanged);
    });
  }

  private warnNoVoicesOnce(): void {
    if (this.hasWarnedNoVoices) return;
    this.hasWarnedNoVoices = true;
    this.callbacks?.onError?.(
      'No browser speaking voices are available. Please read the interviewer questions on screen.'
    );
  }

  private stopRecognitionInternal(): void {
    this.isListeningActive = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore stop errors
      }
    }
  }

  private startAudioLevelLoop(): void {
    if (!this.analyser) return;
    const bufferLength = this.analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        sum += dataArray[i];
      }
      const avg = sum / bufferLength;
      const normalized = this.isMuted || this.isPaused ? 0 : Math.min(1, avg / 95);
      this.callbacks?.onAudioLevel?.(normalized);
      this.levelRafId = requestAnimationFrame(tick);
    };

    this.levelRafId = requestAnimationFrame(tick);
  }
}
