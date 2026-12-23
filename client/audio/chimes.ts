import {
  JAM_STEP_MS,
  PENTATONIC_NOTES,
  type JamInstrumentId,
} from '@shared/activities';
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
  private noiseBuffer: AudioBuffer | null = null;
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

  playBrewStir(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gentle ceramic-cup spoon clink (soft double-tap)
    this.tone(ctx, 980, now, 0.055, 0.025, 'sine');
    this.tone(ctx, 1320, now + 0.065, 0.075, 0.024, 'sine');
  }

  playCombatHit(): void {
    this.playImpactCrunch(false);
  }

  playCombatHeal(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Warm ascending fifth + soft radiant octave shimmer
    this.tone(ctx, 523.25, now, 0.11, 0.045, 'sine');
    this.tone(ctx, 783.99, now + 0.05, 0.16, 0.05, 'sine');
    this.tone(ctx, 1046.5, now + 0.095, 0.18, 0.036, 'triangle');
  }

  playParryClang(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Bright crystalline metallic shimmer + crisp spark burst
    this.tone(ctx, 1046.5, now, 0.2, 0.064, 'triangle');
    this.tone(ctx, 1567.98, now + 0.01, 0.19, 0.052, 'triangle');
    this.tone(ctx, 2093.0, now + 0.02, 0.16, 0.038, 'sine');
    this.filteredNoise(ctx, now, 0.075, 'highpass', 3000, 4800, 1.4, 0.068);
  }

  /** Enemy noticed you (#332): a quick rising blip, lower for bigger enemies */
  playEnemyAlert(radius: number): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 7200 / Math.max(10, radius);
    this.tone(ctx, base, now, 0.06, 0.04, 'triangle');
    this.tone(ctx, base * 1.5, now + 0.05, 0.09, 0.045, 'triangle');
  }

  playDodgeWhoosh(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Silky tactile air-dash sweep
    this.filteredNoise(ctx, now, 0.11, 'bandpass', 650, 2150, 1.8, 0.072);
    this.sweepTone(ctx, 440, 210, now, 0.095, 0.044, 'sine');
  }

  playSwordSlash(comboStep: 1 | 2 | 3): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const isHeavy = comboStep === 3;
    const stepOffset = comboStep - 1;

    // Bandpass noise whoosh widening & rising across combo steps
    const noiseDur = isHeavy ? 0.17 : 0.11 + stepOffset * 0.012;
    const noiseStart = isHeavy ? 850 : 900 + stepOffset * 140;
    const noiseEnd = 2500 + stepOffset * 320;
    this.filteredNoise(
      ctx,
      now,
      noiseDur,
      'bandpass',
      noiseStart,
      noiseEnd,
      isHeavy ? 1.8 : 2.2,
      isHeavy ? 0.105 : 0.076 + stepOffset * 0.01
    );

    // Metallic blade shimmer ascending cleanly across 1 -> 2 -> 3
    const bladeStart = 760 + stepOffset * 180;
    const bladeEnd = 1320 + stepOffset * 340;
    this.sweepTone(
      ctx,
      bladeStart,
      bladeEnd,
      now,
      isHeavy ? 0.13 : 0.09,
      isHeavy ? 0.062 : 0.048 + stepOffset * 0.006,
      'triangle'
    );
    this.sweepTone(
      ctx,
      bladeStart * 2,
      bladeEnd * 1.5,
      now + 0.01,
      isHeavy ? 0.1 : 0.068,
      isHeavy ? 0.036 : 0.026,
      'sine'
    );

    // Deep sub-punch on Combo 3 heavy cleave
    if (isHeavy) {
      this.sweepTone(ctx, 160, 55, now, 0.14, 0.115, 'sine');
    }
  }

  playChargeReady(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Radiant harmonic bell chime signaling armed charge attack
    this.tone(ctx, 1046.5, now, 0.24, 0.068, 'sine');
    this.tone(ctx, 2093.0, now + 0.012, 0.22, 0.052, 'triangle');
    this.tone(ctx, 3136.0, now + 0.026, 0.19, 0.042, 'sine');
    this.filteredNoise(ctx, now, 0.08, 'highpass', 3400, 5200, 1.3, 0.036);
  }

  playChargeRelease(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Wide sweeping noise blast + deep bass drop + bright harmonic chord release
    this.filteredNoise(ctx, now, 0.28, 'bandpass', 520, 3200, 1.1, 0.11);
    this.filteredNoise(ctx, now, 0.15, 'highpass', 1900, 900, 0.9, 0.062);
    this.sweepTone(ctx, 185, 42, now, 0.24, 0.125, 'sine');
    this.tone(ctx, 523.25, now + 0.01, 0.22, 0.054, 'triangle');
    this.tone(ctx, 783.99, now + 0.025, 0.24, 0.052, 'triangle');
    this.tone(ctx, 1046.5, now + 0.04, 0.26, 0.05, 'sine');
    this.tone(ctx, 1567.98, now + 0.055, 0.24, 0.038, 'sine');
  }

  playImpactCrunch(heavy = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Punchy low sine thump + crisp lowpass noise crunch + transient click
    this.sweepTone(
      ctx,
      heavy ? 170 : 150,
      heavy ? 36 : 42,
      now,
      heavy ? 0.145 : 0.095,
      heavy ? 0.125 : 0.095,
      'sine'
    );
    this.filteredNoise(
      ctx,
      now,
      heavy ? 0.12 : 0.075,
      'lowpass',
      heavy ? 2800 : 2200,
      heavy ? 340 : 480,
      1.3,
      heavy ? 0.11 : 0.082
    );
    this.sweepTone(
      ctx,
      heavy ? 1240 : 960,
      260,
      now,
      heavy ? 0.035 : 0.026,
      heavy ? 0.068 : 0.052,
      'triangle'
    );
  }

  playShieldUp(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Fast energetic dome-raise hum (260 -> 520Hz, 75ms)
    this.sweepTone(ctx, 260, 520, now, 0.075, 0.068, 'triangle');
    this.sweepTone(ctx, 520, 1040, now, 0.075, 0.036, 'sine');
    this.filteredNoise(ctx, now, 0.065, 'bandpass', 950, 2100, 2.4, 0.044);
  }

  playShieldClang(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Metallic ringing shield block + crisp highpass spark burst
    this.tone(ctx, 880, now, 0.19, 0.068, 'triangle');
    this.tone(ctx, 1318, now + 0.006, 0.18, 0.056, 'triangle');
    this.tone(ctx, 1780, now + 0.012, 0.16, 0.044, 'sine');
    this.filteredNoise(ctx, now, 0.08, 'highpass', 2800, 4600, 1.3, 0.082);
    this.sweepTone(ctx, 310, 115, now, 0.05, 0.058, 'sine');
  }

  playShieldBump(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Kinetic bass thump + short upward pulse (140 -> 340Hz)
    this.sweepTone(ctx, 130, 48, now, 0.1, 0.105, 'sine');
    this.sweepTone(ctx, 140, 340, now + 0.008, 0.085, 0.068, 'triangle');
    this.filteredNoise(ctx, now, 0.07, 'bandpass', 560, 1250, 1.5, 0.06);
  }

  playShieldShatter(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crisp glass-like highpass noise burst + 4 descending crystalline shard pings
    this.filteredNoise(ctx, now, 0.2, 'highpass', 3200, 900, 1.2, 0.105);
    this.sweepTone(ctx, 220, 68, now, 0.12, 0.078, 'sine');
    this.tone(ctx, 2637.02, now + 0.01, 0.11, 0.052, 'triangle');
    this.tone(ctx, 2093.0, now + 0.045, 0.12, 0.048, 'sine');
    this.tone(ctx, 1567.98, now + 0.082, 0.13, 0.044, 'triangle');
    this.tone(ctx, 1174.66, now + 0.12, 0.15, 0.04, 'sine');
  }

  playBlasterPew(charged = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = charged ? 0.165 : 0.11;

    // Lowpassed sci-fi/arcane blaster chirp (1350 -> 260Hz)
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(charged ? 1480 : 1350, now);
    osc.frequency.exponentialRampToValueAtTime(charged ? 220 : 260, now + dur);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(charged ? 3600 : 3000, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(charged ? 0.085 : 0.068, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    // Crisp transient snap noise
    this.filteredNoise(
      ctx,
      now,
      charged ? 0.065 : 0.042,
      'highpass',
      2400,
      1100,
      1.4,
      charged ? 0.082 : 0.058
    );

    // Charged shot adds harmonic fifth chirp + heavier sub punch
    if (charged) {
      this.sweepTone(ctx, 2025, 390, now + 0.006, 0.145, 0.052, 'triangle');
      this.sweepTone(ctx, 185, 52, now, 0.13, 0.105, 'sine');
    }
  }

  /** Frost Staff: glassy crystal ping (bolt) or a wider icy chord (Blizzard Orb). */
  playStaffCast(charged = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.sweepTone(ctx, charged ? 1760 : 2093, charged ? 1175 : 1568, now, charged ? 0.18 : 0.1, 0.045, 'sine');
    this.tone(ctx, charged ? 2637 : 3136, now + 0.012, charged ? 0.22 : 0.12, 0.03, 'triangle');
    this.filteredNoise(ctx, now, charged ? 0.12 : 0.06, 'highpass', 4200, 2600, 1.2, charged ? 0.06 : 0.04);
    if (charged) this.tone(ctx, 1318.5, now + 0.04, 0.26, 0.035, 'sine');
  }

  /** Ember Axe: heavy low thud + gritty whoosh; step 3 = Earthsplitter. */
  playAxeCleave(step: 1 | 2 | 3): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const heavy = step >= 2;
    this.filteredNoise(ctx, now, heavy ? 0.2 : 0.15, 'bandpass', 520, 1500, 1.6, heavy ? 0.1 : 0.085);
    this.sweepTone(ctx, step === 3 ? 140 : 120, step === 3 ? 30 : 40, now + 0.02, step === 3 ? 0.3 : 0.18, step === 3 ? 0.14 : 0.12, 'sine');
    this.sweepTone(ctx, 420, 260, now, 0.08, 0.04, 'triangle');
    if (step === 3) this.filteredNoise(ctx, now + 0.03, 0.3, 'lowpass', 900, 120, 1.1, 0.1);
  }

  /** Raven Glaive swing: long airy whoosh; thrust/dash = thin fast hiss, shove = short low push. */
  playGlaiveSwing(kind: 1 | 2 | 3 | 'shove' | 'dash'): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'shove') {
      this.filteredNoise(ctx, now, 0.1, 'lowpass', 900, 300, 1.2, 0.08);
      this.sweepTone(ctx, 180, 90, now, 0.1, 0.07, 'sine');
    } else if (kind === 3 || kind === 'dash') {
      if (kind === 'dash') this.filteredNoise(ctx, now, 0.16, 'bandpass', 500, 1800, 1.6, 0.06);
      this.filteredNoise(ctx, now, 0.08, 'bandpass', 2600, 5200, 3, 0.06);
      this.sweepTone(ctx, 1500, 2600, now, 0.06, 0.025, 'sine');
    } else {
      this.filteredNoise(ctx, now, 0.17, 'bandpass', kind === 1 ? 700 : 900, kind === 1 ? 2400 : 1900, 1.8, 0.07);
      this.sweepTone(ctx, 620, 380, now, 0.12, 0.025, 'triangle');
    }
  }

  /**
   * Cindermaw: heavy, no sharp whoosh. 1 = low drag grind, 2 = sub-bass iron thud + clang on impact,
   * fissure = thud + stone rumble, ram = scraping charge, breath = furnace roar + ember crackle.
   */
  playHammerSwing(kind: 1 | 2 | 'fissure' | 'ram' | 'breath'): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 1) {
      this.filteredNoise(ctx, now, 0.24, 'lowpass', 700, 220, 1.2, 0.1);
      this.sweepTone(ctx, 110, 55, now + 0.04, 0.2, 0.1, 'sine');
    } else if (kind === 2 || kind === 'fissure') {
      const t = now + 0.1; // the hammer comes down after the lift
      this.sweepTone(ctx, 95, 28, t, 0.38, 0.18, 'sine');
      this.tone(ctx, 196, t, 0.24, 0.05, 'triangle');
      this.tone(ctx, 466, t, 0.18, 0.03, 'square');
      this.filteredNoise(ctx, t, 0.4, 'lowpass', 600, 80, 1, kind === 'fissure' ? 0.14 : 0.1);
    } else if (kind === 'ram') {
      this.filteredNoise(ctx, now, 0.3, 'bandpass', 300, 900, 1.4, 0.09);
      this.sweepTone(ctx, 70, 140, now, 0.26, 0.09, 'sawtooth');
    } else {
      this.filteredNoise(ctx, now, 0.5, 'lowpass', 1800, 300, 0.8, 0.12);
      this.sweepTone(ctx, 82, 60, now, 0.45, 0.08, 'sawtooth');
      for (let k = 0; k < 4; k++) {
        this.filteredNoise(ctx, now + 0.08 + k * 0.07, 0.02, 'highpass', 3500, 2500, 2, 0.05);
      }
    }
  }

  /** Raven Glaive hit by zone: blade = metallic slice, haft = dull wooden thwack (shove adds a thud). */
  playGlaiveHit(zone: 'blade' | 'haft', heavy: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (zone === 'blade') {
      this.filteredNoise(ctx, now, 0.07, 'highpass', 5200, 2600, 1.4, 0.07);
      this.tone(ctx, 2637, now, 0.14, 0.045, 'triangle');
      this.tone(ctx, 3951, now + 0.008, 0.1, 0.025, 'sine');
      this.sweepTone(ctx, 160, 50, now, 0.09, heavy ? 0.1 : 0.07, 'sine');
    } else {
      this.tone(ctx, 330, now, 0.06, 0.07, 'triangle');
      this.filteredNoise(ctx, now, 0.06, 'bandpass', 700, 400, 2.5, 0.09);
      this.sweepTone(ctx, heavy ? 130 : 200, 60, now, heavy ? 0.16 : 0.08, heavy ? 0.12 : 0.07, 'sine');
    }
  }

  /** Freeze / Blizzard Orb burst: ice shatter (bright glass noise + falling crystal pings). */
  playFreezeShatter(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.filteredNoise(ctx, now, 0.18, 'highpass', 5200, 2400, 1.3, 0.085);
    this.tone(ctx, 3136, now, 0.1, 0.04, 'sine');
    this.tone(ctx, 2637, now + 0.035, 0.11, 0.038, 'triangle');
    this.tone(ctx, 1976, now + 0.07, 0.14, 0.034, 'sine');
  }

  playBombPlant(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Mechanical metallic clink + low thud
    this.sweepTone(ctx, 155, 58, now, 0.085, 0.085, 'sine');
    this.tone(ctx, 1180, now + 0.008, 0.06, 0.05, 'triangle');
    this.tone(ctx, 1760, now + 0.022, 0.075, 0.044, 'sine');
    this.filteredNoise(ctx, now, 0.036, 'bandpass', 1800, 1200, 2.4, 0.05);
  }

  playBombBoom(charged = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Deep sub-bass sine boom (110 -> 28Hz) + lowpass explosion roar (900 -> 110Hz) + crackle transient
    this.sweepTone(
      ctx,
      110,
      28,
      now,
      charged ? 0.38 : 0.28,
      charged ? 0.13 : 0.115,
      'sine'
    );
    this.filteredNoise(
      ctx,
      now,
      charged ? 0.42 : 0.3,
      'lowpass',
      charged ? 1050 : 900,
      110,
      1.1,
      charged ? 0.125 : 0.105
    );
    this.filteredNoise(
      ctx,
      now,
      0.085,
      'bandpass',
      2600,
      850,
      1.3,
      charged ? 0.095 : 0.075
    );
    if (charged) {
      this.sweepTone(ctx, 230, 48, now + 0.018, 0.22, 0.068, 'triangle');
    }
  }

  /** Q/E weapon ability cast (§6.6): one chime per weapon family, pitch-shifted per ability. */
  playWeaponAbility(abilityId: string): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    switch (abilityId) {
      case 'lunge-strike':
      case 'guard-breaker':
      case 'riposte-spin': {
        // Sword: low steel ring + rising blade whoosh
        const k = abilityId === 'lunge-strike' ? 1 : abilityId === 'guard-breaker' ? 0.84 : 1.26;
        this.filteredNoise(ctx, now, 0.14, 'bandpass', 700 * k, 2600 * k, 2, 0.08);
        this.tone(ctx, 392 * k, now, 0.2, 0.05, 'triangle');
        this.tone(ctx, 784 * k, now + 0.03, 0.22, 0.04, 'sine');
        if (abilityId === 'guard-breaker') this.sweepTone(ctx, 150, 50, now, 0.12, 0.1, 'sine');
        break;
      }
      case 'roll-reload':
      case 'scatter-shot':
      case 'hunters-mark': {
        // Blaster: bright two-note chirp
        const k = abilityId === 'roll-reload' ? 1 : abilityId === 'scatter-shot' ? 0.8 : 1.33;
        this.sweepTone(ctx, 1200 * k, 1800 * k, now, 0.07, 0.04, 'square');
        this.tone(ctx, 1568 * k, now + 0.06, 0.12, 0.04, 'triangle');
        this.filteredNoise(ctx, now, 0.05, 'highpass', 2600, 1400, 1.2, 0.05);
        break;
      }
      case 'healing-mist':
      case 'sticky-bomb':
      case 'gravity-well': {
        // Bomb: soft glass bubble pop + low hum
        const k = abilityId === 'healing-mist' ? 1.2 : abilityId === 'sticky-bomb' ? 1 : 0.7;
        this.sweepTone(ctx, 330 * k, 660 * k, now, 0.12, 0.05, 'sine');
        this.tone(ctx, 990 * k, now + 0.05, 0.18, 0.035, 'triangle');
        this.sweepTone(ctx, 140 * k, 70 * k, now, 0.16, 0.07, 'sine');
        break;
      }
      case 'frost-nova':
      case 'glacial-path':
      case 'shatter': {
        // Staff: glassy shimmer, shatter adds the ice burst
        const k = abilityId === 'frost-nova' ? 1 : abilityId === 'glacial-path' ? 0.84 : 1.19;
        this.tone(ctx, 1568 * k, now, 0.2, 0.04, 'sine');
        this.tone(ctx, 2349 * k, now + 0.03, 0.2, 0.03, 'triangle');
        this.filteredNoise(ctx, now, 0.14, 'highpass', 4000, 2000, 1.2, 0.05);
        if (abilityId === 'shatter') this.playFreezeShatter();
        break;
      }
      case 'leap-slam':
      case 'war-cry':
      case 'bloodthirst': {
        // Axe: low thud; war cry adds a rough horn, bloodthirst a dark pulse
        this.sweepTone(ctx, 130, 38, now, 0.22, 0.12, 'sine');
        if (abilityId === 'war-cry') this.sweepTone(ctx, 196, 247, now, 0.35, 0.05, 'sawtooth');
        else if (abilityId === 'bloodthirst') this.sweepTone(ctx, 220, 110, now, 0.25, 0.05, 'triangle');
        else this.filteredNoise(ctx, now, 0.22, 'lowpass', 1100, 140, 1.1, 0.1);
        break;
      }
      case 'battering-charge':
      case 'crater-of-doom': {
        // Cindermaw: grinding charge / deep crater boom
        this.sweepTone(ctx, 90, 26, now, 0.4, 0.16, 'sine');
        this.filteredNoise(ctx, now, 0.4, 'lowpass', abilityId === 'crater-of-doom' ? 900 : 500, 90, 1, 0.12);
        break;
      }
      case 'stoke-the-furnace': {
        // Haft thump, then the furnace catching
        this.sweepTone(ctx, 120, 50, now, 0.14, 0.1, 'sine');
        this.filteredNoise(ctx, now + 0.06, 0.45, 'bandpass', 500, 1400, 0.9, 0.09);
        break;
      }
      case 'pole-vault': {
        // Glaive: airy rising whoosh
        this.filteredNoise(ctx, now, 0.24, 'bandpass', 600, 2400, 1.6, 0.07);
        this.sweepTone(ctx, 330, 660, now, 0.2, 0.035, 'triangle');
        break;
      }
      case 'raven-call': {
        // Two raspy caws
        for (let k = 0; k < 2; k++) {
          const t = now + k * 0.17;
          this.sweepTone(ctx, 760, 520, t, 0.12, 0.05, 'sawtooth');
          this.sweepTone(ctx, 1150, 800, t, 0.12, 0.025, 'square');
          this.filteredNoise(ctx, t, 0.1, 'bandpass', 1500, 1100, 2.5, 0.04);
        }
        break;
      }
      case 'fortunes-roll': {
        // Dice rattle, then a settle tick
        for (let k = 0; k < 5; k++) {
          this.filteredNoise(ctx, now + k * 0.045 + (k % 2) * 0.01, 0.025, 'bandpass', 2400 - k * 150, 1800, 4, 0.07);
        }
        this.tone(ctx, 1318.5, now + 0.26, 0.12, 0.04, 'triangle');
        break;
      }
    }
  }

  playHeartPickup(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Warm ascending triad (D5 -> G5 -> D6) sparkle
    this.tone(ctx, 587.33, now, 0.12, 0.054, 'sine');
    this.tone(ctx, 783.99, now + 0.055, 0.14, 0.058, 'sine');
    this.tone(ctx, 1174.66, now + 0.11, 0.22, 0.062, 'triangle');
    this.tone(ctx, 2349.32, now + 0.12, 0.14, 0.028, 'sine');
  }

  playCrystalPickup(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Bright glassy coin/crystal double-chink (E6 -> A6)
    this.tone(ctx, 1318.51, now, 0.09, 0.058, 'sine');
    this.tone(ctx, 2637.02, now, 0.05, 0.026, 'triangle');
    this.tone(ctx, 1760.0, now + 0.052, 0.16, 0.065, 'sine');
    this.tone(ctx, 3520.0, now + 0.056, 0.09, 0.028, 'triangle');
  }

  playJamNote(instrument: JamInstrumentId, noteIndex: number): void {
    const ctx = this.readyContext();
    if (!ctx) return;

    const safeIndex = Number.isFinite(noteIndex)
      ? Math.max(0, Math.min(7, Math.floor(noteIndex)))
      : 0;
    const note = PENTATONIC_NOTES[safeIndex];
    if (!note) return;

    // Quantize playback to the shared room eighth-note beat grid
    const stepSec = JAM_STEP_MS / 1000;
    const wallPhase = (Date.now() % JAM_STEP_MS) / 1000;
    const delay = wallPhase < 0.04 ? 0 : Math.min(stepSec, stepSec - wallPhase);
    const when = ctx.currentTime + delay;
    const freq = note.freqHz;

    if (instrument === 'kalimba') {
      // Warm plucked sine fundamental + soft triangle 2x overtone
      this.tone(ctx, freq, when, 0.28, 0.042, 'sine');
      this.tone(ctx, freq * 2, when, 0.22, 0.014, 'triangle');
    } else if (instrument === 'marimba') {
      // Woody mellow triangle fundamental + crisp short sine 4x click transient
      this.tone(ctx, freq, when, 0.22, 0.046, 'triangle');
      this.tone(ctx, freq * 4, when, 0.036, 0.016, 'sine');
    } else {
      // Dreamy lo-fi triangle + subtly detuned sine (+3Hz) pad
      this.tone(ctx, freq, when, 0.36, 0.036, 'triangle');
      this.tone(ctx, freq + 3, when, 0.36, 0.022, 'sine');
    }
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
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * 0.6));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        channel[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  private readyContext(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  private filteredNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    Q: number,
    peakGain: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    if (duration > this.noiseBuffer.duration) {
      src.loop = true;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(Q, startTime);
    filter.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration
      );
    }

    const gain = ctx.createGain();
    const attack = Math.min(0.01, duration * 0.18);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, peakGain),
      startTime + attack
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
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

    const attack = Math.min(0.014, duration * 0.25);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private sweepTone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    type: OscillatorType
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    const attack = Math.min(0.012, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}

export const soundEngine = new SoundEngine();
