import type { JukeboxTrackId } from '@shared/protocol';

const MUTE_STORAGE_KEY = 'pp_muted';

const TRACK_NOTES: Record<Exclude<JukeboxTrackId, 'off'>, { tempoMs: number; notes: number[]; wave: OscillatorType }> = {
  'cafe-breeze': {
    tempoMs: 520,
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 392.0], // Cmaj7 cozy loop
    wave: 'sine',
  },
  'twilight-synth': {
    tempoMs: 460,
    notes: [220.0, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66], // Am9 chillwave
    wave: 'triangle',
  },
  'rainy-study': {
    tempoMs: 620,
    notes: [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0, 523.25], // Fmaj7 music box
    wave: 'sine',
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private currentTrack: JukeboxTrackId = 'off';
  private loopTimer: number | null = null;
  private stepIndex = 0;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
    if (next) {
      this.stopJukeboxTimer();
    } else if (this.currentTrack !== 'off') {
      this.startJukeboxTimer();
    }
  }

  setJukeboxTrack(track: JukeboxTrackId): void {
    this.currentTrack = track;
    this.stepIndex = 0;
    this.stopJukeboxTimer();
    if (track !== 'off' && !this.muted) {
      this.startJukeboxTimer();
    }
  }

  private startJukeboxTimer(): void {
    if (typeof window === 'undefined' || this.currentTrack === 'off') return;
    const cfg = TRACK_NOTES[this.currentTrack];
    if (!cfg) return;
    this.stopJukeboxTimer();
    this.loopTimer = window.setInterval(() => {
      const ctx = this.readyContext();
      if (!ctx || this.currentTrack === 'off') return;
      const trackCfg = TRACK_NOTES[this.currentTrack];
      if (!trackCfg) return;
      const freq = trackCfg.notes[this.stepIndex % trackCfg.notes.length];
      this.stepIndex += 1;
      if (freq) {
        this.tone(ctx, freq, ctx.currentTime, 0.42, 0.016, trackCfg.wave);
      }
    }, cfg.tempoMs);
  }

  private stopJukeboxTimer(): void {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  playChatPop(isSelf: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const baseFreq = isSelf ? 587.33 : 493.88; // D5 vs B4
    this.tone(ctx, baseFreq, now, 0.085, 0.045, 'sine');
    this.tone(ctx, baseFreq * 1.25, now + 0.035, 0.09, 0.03, 'triangle');
  }

  playEmoteChime(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 659.25, now, 0.09, 0.04, 'sine'); // E5
    this.tone(ctx, 880.0, now + 0.055, 0.13, 0.04, 'sine'); // A5
  }

  playPortalWhoosh(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 392.0, now, 0.14, 0.038, 'sine'); // G4
    this.tone(ctx, 493.88, now + 0.06, 0.15, 0.038, 'sine'); // B4
    this.tone(ctx, 587.33, now + 0.12, 0.2, 0.04, 'triangle'); // D5
  }

  playJoinChime(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 523.25, now, 0.12, 0.03, 'sine'); // C5
    this.tone(ctx, 659.25, now + 0.07, 0.15, 0.025, 'sine'); // E5
  }

  playRewardChime(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 523.25, now, 0.14, 0.036, 'sine'); // C5
    this.tone(ctx, 659.25, now + 0.065, 0.15, 0.038, 'sine'); // E5
    this.tone(ctx, 783.99, now + 0.13, 0.17, 0.04, 'sine'); // G5
    this.tone(ctx, 1046.5, now + 0.2, 0.28, 0.042, 'triangle'); // C6
  }

  playCelebrationChime(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 523.25, now, 0.16, 0.03, 'sine'); // C5
    this.tone(ctx, 659.25, now + 0.055, 0.18, 0.032, 'sine'); // E5
    this.tone(ctx, 783.99, now + 0.11, 0.2, 0.034, 'triangle'); // G5
    this.tone(ctx, 987.77, now + 0.165, 0.22, 0.034, 'sine'); // B5
    this.tone(ctx, 1174.66, now + 0.22, 0.26, 0.034, 'triangle'); // D6
    this.tone(ctx, 1567.98, now + 0.28, 0.38, 0.032, 'sine'); // G6 starlight top
  }

  playCastSplash(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Gentle downward sine pitch-drop (water plop)
    const plop = ctx.createOscillator();
    const plopGain = ctx.createGain();
    plop.type = 'sine';
    plop.frequency.setValueAtTime(420, now);
    plop.frequency.exponentialRampToValueAtTime(165, now + 0.13);
    plopGain.gain.setValueAtTime(0.0001, now);
    plopGain.gain.exponentialRampToValueAtTime(0.048, now + 0.015);
    plopGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    plop.connect(plopGain);
    plopGain.connect(ctx.destination);
    plop.start(now);
    plop.stop(now + 0.17);

    // Tiny rising bubble pop
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(290, now + 0.085);
    pop.frequency.exponentialRampToValueAtTime(640, now + 0.165);
    popGain.gain.setValueAtTime(0.0001, now + 0.085);
    popGain.gain.exponentialRampToValueAtTime(0.032, now + 0.1);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    pop.connect(popGain);
    popGain.connect(ctx.destination);
    pop.start(now + 0.085);
    pop.stop(now + 0.2);
  }

  playBiteChime(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 880.0, now, 0.11, 0.045, 'triangle'); // A5
    this.tone(ctx, 1318.51, now + 0.075, 0.16, 0.05, 'sine'); // E6
  }

  playReelTick(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    this.tone(ctx, 820, ctx.currentTime, 0.032, 0.018, 'triangle');
  }

  playCatchFanfare(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, 523.25, now, 0.14, 0.036, 'sine'); // C5
    this.tone(ctx, 659.25, now + 0.06, 0.15, 0.038, 'sine'); // E5
    this.tone(ctx, 783.99, now + 0.12, 0.17, 0.04, 'triangle'); // G5
    this.tone(ctx, 987.77, now + 0.18, 0.19, 0.04, 'sine'); // B5
    this.tone(ctx, 1046.5, now + 0.245, 0.32, 0.046, 'triangle'); // C6
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private readyContext(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    type: OscillatorType
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}

export const soundEngine = new SoundEngine();
