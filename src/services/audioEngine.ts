import type { PlaybackStatus, RadioStation } from '../types/radio';

type StatusListener = (status: PlaybackStatus, errorMessage?: string) => void;

class RadioAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private statusListener: StatusListener | null = null;
  private errorCallback: (() => void) | null = null;
  private loadTimeoutId: number | null = null;
  private currentRequestToken = 0;
  private isIntentionalStop = false;

  private ensureAudioElement(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const el = new Audio();
    el.preload = 'none';
    el.crossOrigin = 'anonymous';

    el.addEventListener('playing', () => {
      this.clearLoadTimeout();
      this.statusListener?.('playing');
    });

    el.addEventListener('waiting', () => {
      if (!this.isIntentionalStop) {
        this.statusListener?.('tuning');
      }
    });

    el.addEventListener('pause', () => {
      this.clearLoadTimeout();
      if (this.isIntentionalStop) {
        this.statusListener?.('paused');
      }
    });

    el.addEventListener('error', () => {
      this.clearLoadTimeout();
      if (this.isIntentionalStop) return;
      this.statusListener?.('error', 'Stream unavailable');
      this.errorCallback?.();
    });

    this.audio = el;
    return el;
  }

  private clearLoadTimeout(): void {
    if (this.loadTimeoutId !== null) {
      window.clearTimeout(this.loadTimeoutId);
      this.loadTimeoutId = null;
    }
  }

  public setListeners(onStatus: StatusListener, onStreamError: () => void): void {
    this.statusListener = onStatus;
    this.errorCallback = onStreamError;
  }

  /**
   * Subtle procedural Web Audio API shortwave tuning static + soft carrier sweep (~260ms).
   * Zero external audio files, zero memory bloat.
   */
  public playTuningSound(): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }

      const ctx = this.audioCtx;
      const now = ctx.currentTime;
      const duration = 0.24;

      // Soft filtered white noise burst
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        channel[i] = (Math.random() * 2 - 1) * 0.35;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + duration * 0.65);
      filter.frequency.exponentialRampToValueAtTime(1200, now + duration);
      filter.Q.value = 2.4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + duration);

      // Gentle tuning whistle carrier
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + duration * 0.8);
      oscGain.gain.setValueAtTime(0.001, now);
      oscGain.gain.linearRampToValueAtTime(0.018, now + 0.05);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Ignore Web Audio restriction errors
    }
  }

  public async playStation(station: RadioStation, playStatic: boolean): Promise<void> {
    const token = ++this.currentRequestToken;
    this.isIntentionalStop = false;
    this.clearLoadTimeout();

    if (playStatic) {
      this.playTuningSound();
    }

    const el = this.ensureAudioElement();
    this.statusListener?.('tuning');

    // Cleanly release any previous stream before opening the next one
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      // Ignore cleanup errors
    }

    // Some streams reject CORS anonymous headers; allow seamless playback without CORS tainting
    el.crossOrigin = null;
    el.src = station.url;
    el.load();

    // Update lock-screen Media Session metadata
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: station.name,
          artist: `${station.city}, ${station.country}`,
          album: 'Radio World',
        });
      } catch {
        // Ignore MediaSession errors
      }
    }

    // Timeout guard if stream stalls silently on mobile networks
    this.loadTimeoutId = window.setTimeout(() => {
      if (token !== this.currentRequestToken || this.isIntentionalStop) return;
      if (el.readyState < 2 || el.paused) {
        this.statusListener?.('error', 'Connection timed out');
        this.errorCallback?.();
      }
    }, 10000);

    try {
      await el.play();
      if (token !== this.currentRequestToken) return;
      this.clearLoadTimeout();
      this.statusListener?.('playing');
    } catch (err) {
      if (token !== this.currentRequestToken || this.isIntentionalStop) return;
      this.clearLoadTimeout();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        this.statusListener?.('paused', 'Tap Play to start audio');
      } else if (name !== 'AbortError') {
        this.statusListener?.('error', 'Unable to play stream');
        this.errorCallback?.();
      }
    }
  }

  public stop(): void {
    this.currentRequestToken++;
    this.isIntentionalStop = true;
    this.clearLoadTimeout();
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        // Ignore
      }
    }
    this.statusListener?.('paused');
  }

  public setMediaSessionHandlers(handlers: { onPlay: () => void; onPause: () => void; onNext: () => void }): void {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', handlers.onPlay);
      navigator.mediaSession.setActionHandler('pause', handlers.onPause);
      navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext);
    } catch {
      // Ignore unsupported handlers
    }
  }

  public dispose(): void {
    this.stop();
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}

export const radioAudioEngine = new RadioAudioEngine();
