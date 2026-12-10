import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FishingStruggleParams,
  FishSizeTier,
  SpeciesDef,
  SpeciesRarity,
} from '@shared/codex';
import { Sparkles, X } from 'lucide-react';
import { soundEngine } from '../audio/chimes';

export type FishingAttemptInfo = FishingStruggleParams;

export interface FishingCatchResult {
  species: SpeciesDef;
  sizeCm: number;
  sizeTier: FishSizeTier;
  rodName: string;
  isNewDiscovery: boolean;
  isNewRecord: boolean;
  granted: number;
}

export interface FishingOverlayProps {
  spotLabel: string;
  attempt: FishingAttemptInfo;
  onBiteStateChange: (biting: boolean) => void;
  onComplete: (attemptId: string, perfect: boolean) => Promise<FishingCatchResult | null>;
  onFishAgain: () => void;
  onClose: () => void;
}

type FishingPhase = 'waiting' | 'bite' | 'reeling' | 'result' | 'escaped';
type EscapeReason = 'got-away' | 'snapped';

const WAIT_MIN_MS = 1200;
const WAIT_RANGE_MS = 800;
const BITE_WINDOW_MS = 2600;

const INITIAL_CATCHER_LEFT = 0.36;
const INITIAL_FISH_POS = 0.42;
const INITIAL_PROGRESS = 0.28;
const OVERLAP_MARGIN = 0.025;
const REEL_ACCEL = 1.65;
const DRIFT_ACCEL = -1.45;
const VEL_DAMPING = 3.4;
const EDGE_BOUNCE = 0.25;
const TENSION_THRESHOLD = 0.22;
const PERFECT_FLOOR = 0.2;
const REEL_TICK_MS = 420;
const FISH_MIN_POS = 0.06;
const FISH_MAX_POS = 0.94;

const RARITY_STYLES: Record<
  SpeciesRarity,
  { label: string; pill: string; badge: string }
> = {
  common: {
    label: 'Common',
    pill: 'border-sky-300/30 bg-sky-400/15 text-sky-200',
    badge: 'border-sky-300/35 bg-sky-400/15',
  },
  uncommon: {
    label: 'Uncommon',
    pill: 'border-emerald-300/35 bg-emerald-400/15 text-emerald-200',
    badge: 'border-emerald-300/40 bg-emerald-400/15',
  },
  rare: {
    label: 'Rare',
    pill: 'border-violet-300/40 bg-violet-400/20 text-violet-200',
    badge: 'border-violet-300/45 bg-violet-400/20',
  },
  mythic: {
    label: 'Mythic',
    pill: 'border-amber-300/50 bg-amber-400/20 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.3)]',
    badge: 'border-amber-300/55 bg-amber-400/20 shadow-[0_0_20px_rgba(251,191,36,0.35)]',
  },
};

const CATCHER_OVERLAP_CLASS =
  'pointer-events-none absolute inset-y-1 rounded-xl border border-emerald-200/85 bg-gradient-to-b from-emerald-400/55 via-teal-400/45 to-emerald-500/55 shadow-[0_0_16px_rgba(52,211,153,0.55)] transition-colors duration-100';
const CATCHER_OUTSIDE_CLASS =
  'pointer-events-none absolute inset-y-1 rounded-xl border border-amber-300/70 bg-gradient-to-b from-amber-400/35 via-rose-400/30 to-amber-500/35 shadow-[0_0_12px_rgba(251,146,60,0.35)] transition-colors duration-100';

const FISH_BUBBLE_OVERLAP_CLASS =
  'flex h-7 w-7 items-center justify-center rounded-full border border-emerald-200/80 bg-emerald-400/25 shadow-[0_0_14px_rgba(52,211,153,0.75)] transition-colors duration-100';
const FISH_BUBBLE_OUTSIDE_CLASS =
  'flex h-7 w-7 items-center justify-center rounded-full border border-amber-300/75 bg-amber-400/20 shadow-[0_0_14px_rgba(251,191,36,0.55)] transition-colors duration-100';

const TRACK_CALM_CLASS =
  'relative h-10 overflow-hidden rounded-2xl border border-sky-300/20 bg-slate-950/85 transition-colors duration-150';
const TRACK_TENSE_CLASS =
  'relative h-10 overflow-hidden rounded-2xl border border-rose-400/85 bg-slate-950/85 shadow-[0_0_18px_rgba(244,63,94,0.35)] transition-colors duration-150';

const PROGRESS_OVERLAP_CLASS =
  'h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 shadow-[0_0_10px_rgba(52,211,153,0.65)] transition-colors duration-150';
const PROGRESS_DRIFT_CLASS =
  'h-full rounded-full bg-gradient-to-r from-amber-400 to-sky-300 transition-colors duration-150';
const PROGRESS_TENSE_CLASS =
  'h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 shadow-[0_0_10px_rgba(244,63,94,0.65)] transition-colors duration-150';

const REEL_BTN_IDLE_CLASS =
  'flex w-full cursor-pointer select-none items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-4 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-emerald-950/50 transition hover:brightness-105 disabled:cursor-default disabled:opacity-65';
const REEL_BTN_HELD_CLASS =
  'flex w-full cursor-pointer select-none items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 px-4 py-2.5 text-sm font-black text-slate-950 shadow-[0_0_22px_rgba(52,211,153,0.55)] scale-[0.985] transition disabled:cursor-default disabled:opacity-65';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

function playReelTickSafe(): void {
  soundEngine.playReelTick();
}

export function FishingOverlay({
  spotLabel,
  attempt,
  onBiteStateChange,
  onComplete,
  onFishAgain,
  onClose,
}: FishingOverlayProps) {
  const [phase, setPhase] = useState<FishingPhase>('waiting');
  const [completing, setCompleting] = useState(false);
  const [result, setResult] = useState<FishingCatchResult | null>(null);
  const [escapeReason, setEscapeReason] = useState<EscapeReason>('got-away');

  const phaseRef = useRef<FishingPhase>(phase);
  phaseRef.current = phase;

  const activeAttemptIdRef = useRef(attempt.attemptId);
  const completingRef = useRef(false);
  const pointerHeldRef = useRef(false);
  const keyHeldRef = useRef(false);

  const biteBarElRef = useRef<HTMLDivElement | null>(null);
  const trackElRef = useRef<HTMLDivElement | null>(null);
  const tensionWashElRef = useRef<HTMLDivElement | null>(null);
  const catcherElRef = useRef<HTMLDivElement | null>(null);
  const fishElRef = useRef<HTMLDivElement | null>(null);
  const fishBubbleElRef = useRef<HTMLDivElement | null>(null);
  const fishIconElRef = useRef<HTMLSpanElement | null>(null);
  const progressElRef = useRef<HTMLDivElement | null>(null);
  const reelBtnElRef = useRef<HTMLButtonElement | null>(null);

  const onBiteRef = useRef(onBiteStateChange);
  onBiteRef.current = onBiteStateChange;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Reset attempt state and start calm bobber wait whenever a new attempt arrives
  useEffect(() => {
    activeAttemptIdRef.current = attempt.attemptId;
    completingRef.current = false;
    pointerHeldRef.current = false;
    keyHeldRef.current = false;

    setPhase('waiting');
    setCompleting(false);
    setResult(null);
    setEscapeReason('got-away');

    soundEngine.playCastSplash();

    const waitMs = WAIT_MIN_MS + Math.random() * WAIT_RANGE_MS;
    const waitTimer = window.setTimeout(() => {
      if (activeAttemptIdRef.current === attempt.attemptId) {
        setPhase('bite');
      }
    }, waitMs);

    return () => {
      window.clearTimeout(waitTimer);
    };
  }, [attempt.attemptId]);

  // Sync bobber biting state cleanly on transitions into/out of 'bite'
  const prevBitingRef = useRef(false);
  useEffect(() => {
    const biting = phase === 'bite';
    if (biting !== prevBitingRef.current) {
      prevBitingRef.current = biting;
      onBiteRef.current(biting);
    }
  }, [phase]);

  // Bite window countdown (2.6s generous hook window)
  useEffect(() => {
    if (phase !== 'bite') return;
    soundEngine.playBiteChime();

    const startedAt = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const remaining = Math.max(0, 1 - (now - startedAt) / BITE_WINDOW_MS);
      if (biteBarElRef.current) {
        biteBarElRef.current.style.transform = `scaleX(${remaining})`;
      }
      if (remaining > 0) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    const expireTimer = window.setTimeout(() => {
      setEscapeReason('got-away');
      setPhase((curr) => (curr === 'bite' ? 'escaped' : curr));
    }, BITE_WINDOW_MS);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(expireTimer);
    };
  }, [phase]);

  const handleHook = useCallback(() => {
    if (phaseRef.current !== 'bite') return;
    pointerHeldRef.current = false;
    keyHeldRef.current = false;
    setPhase('reeling');
  }, []);

  // 60fps tactile tug-of-war struggle loop (direct DOM refs — zero 60fps React re-renders)
  useEffect(() => {
    if (phase !== 'reeling') return;

    const attemptId = attempt.attemptId;
    const catcherWidth = Math.min(0.56, Math.max(0.18, attempt.catcherWidth));
    const maxCatcherLeft = Math.max(0, 1 - catcherWidth);

    let catcherLeft = Math.min(maxCatcherLeft, Math.max(0, INITIAL_CATCHER_LEFT));
    let catcherVel = 0;

    let fishPos = INITIAL_FISH_POS;
    let fishTarget = INITIAL_FISH_POS;
    let fishPauseLeft = 0.35;
    let fishSurgeMult = 1;
    let fishFacing = 1;
    let lastSwimDir = Math.random() < 0.5 ? -1 : 1;

    let progress = INITIAL_PROGRESS;
    let hadEscape = false;
    let lastTickAt = 0;

    let prevOverlapping: boolean | null = null;
    let prevTense: boolean | null = null;
    let prevHolding: boolean | null = null;
    let prevFacing: number | null = null;

    let lastNow = performance.now();
    let rafId = 0;
    let stopped = false;

    const finishCatch = async () => {
      if (completingRef.current) return;
      completingRef.current = true;
      pointerHeldRef.current = false;
      keyHeldRef.current = false;
      setCompleting(true);

      try {
        const catchResult = await onCompleteRef.current(attemptId, !hadEscape);
        if (activeAttemptIdRef.current !== attemptId) return;
        if (catchResult) {
          soundEngine.playCatchFanfare();
          setResult(catchResult);
          setPhase('result');
        } else {
          setEscapeReason('got-away');
          setPhase('escaped');
        }
      } catch {
        if (activeAttemptIdRef.current !== attemptId) return;
        setEscapeReason('got-away');
        setPhase('escaped');
      } finally {
        if (activeAttemptIdRef.current === attemptId) {
          completingRef.current = false;
          setCompleting(false);
        }
      }
    };

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      const holding = pointerHeldRef.current || keyHeldRef.current;

      // 1. Player catcher bar physics (smooth thrust + drift + damping + soft edge bounce)
      const accel = holding ? REEL_ACCEL : DRIFT_ACCEL;
      catcherVel += accel * dt;
      catcherVel *= Math.exp(-VEL_DAMPING * dt);
      catcherLeft += catcherVel * dt;

      if (catcherLeft < 0) {
        catcherLeft = 0;
        catcherVel = Math.abs(catcherVel) * EDGE_BOUNCE;
      } else if (catcherLeft > maxCatcherLeft) {
        catcherLeft = maxCatcherLeft;
        catcherVel = -Math.abs(catcherVel) * EDGE_BOUNCE;
      }

      // 2. Living fish tug-of-war AI (back-and-forth darts + organic easing + calm pauses)
      if (fishPauseLeft > 0) {
        fishPauseLeft -= dt;
        if (fishPauseLeft <= 0) {
          let dir = -lastSwimDir;
          if (fishPos < 0.22) {
            dir = 1;
          } else if (fishPos > 0.78) {
            dir = -1;
          } else if (Math.random() < 0.22) {
            dir = lastSwimDir;
          }
          lastSwimDir = dir;

          const maxStep = dir > 0 ? FISH_MAX_POS - fishPos : fishPos - FISH_MIN_POS;
          const minStep = Math.min(maxStep, 0.16);
          const span = Math.max(0, Math.min(maxStep, 0.52) - minStep);
          const step = minStep + Math.random() * span;
          fishTarget = Math.min(FISH_MAX_POS, Math.max(FISH_MIN_POS, fishPos + dir * step));

          const isLively =
            attempt.fishSpeed >= 0.28 ||
            attempt.sizeTier === 'big' ||
            attempt.sizeTier === 'trophy';
          fishSurgeMult = isLively && Math.random() < 0.3 ? 1.18 + Math.random() * 0.12 : 1;

          if (Math.abs(fishTarget - fishPos) > 0.005) {
            fishFacing = fishTarget > fishPos ? 1 : -1;
          }
        }
      } else {
        const diff = fishTarget - fishPos;
        const dist = Math.abs(diff);
        if (dist <= 0.008) {
          fishPos = fishTarget;
          fishPauseLeft = (attempt.fishPauseMs / 1000) * (0.65 + Math.random() * 0.7);
        } else {
          const ease = dist < 0.05 ? 0.35 + 0.65 * (dist / 0.05) : 1;
          const move = Math.min(dist, attempt.fishSpeed * fishSurgeMult * ease * dt);
          fishPos += Math.sign(diff) * move;
        }
      }

      // 3. Overlap check & progress gauge
      const overlapping =
        fishPos >= catcherLeft - OVERLAP_MARGIN &&
        fishPos <= catcherLeft + catcherWidth + OVERLAP_MARGIN;

      if (overlapping) {
        progress = Math.min(1, progress + attempt.fillRate * dt);
        if (now - lastTickAt >= REEL_TICK_MS) {
          lastTickAt = now;
          playReelTickSafe();
        }
      } else {
        progress = Math.max(0, progress - attempt.drainRate * dt);
        if (progress < PERFECT_FLOOR) {
          hadEscape = true;
        }
      }

      const tense = progress < TENSION_THRESHOLD;

      // 4. Direct DOM mutations (zero React state allocations)
      if (catcherElRef.current) {
        catcherElRef.current.style.left = `${catcherLeft * 100}%`;
        if (overlapping !== prevOverlapping) {
          catcherElRef.current.className = overlapping
            ? CATCHER_OVERLAP_CLASS
            : CATCHER_OUTSIDE_CLASS;
          catcherElRef.current.dataset.overlapping = overlapping ? 'true' : 'false';
        }
      }

      if (fishElRef.current) {
        fishElRef.current.style.left = `${fishPos * 100}%`;
      }
      if (fishBubbleElRef.current && overlapping !== prevOverlapping) {
        fishBubbleElRef.current.className = overlapping
          ? FISH_BUBBLE_OVERLAP_CLASS
          : FISH_BUBBLE_OUTSIDE_CLASS;
      }
      if (fishIconElRef.current && fishFacing !== prevFacing) {
        fishIconElRef.current.style.transform =
          fishFacing > 0 ? 'scaleX(-1)' : 'scaleX(1)';
        prevFacing = fishFacing;
      }

      if (trackElRef.current && tense !== prevTense) {
        trackElRef.current.className = tense ? TRACK_TENSE_CLASS : TRACK_CALM_CLASS;
      }
      if (tensionWashElRef.current && tense !== prevTense) {
        tensionWashElRef.current.style.opacity = tense ? '1' : '0';
      }

      if (progressElRef.current) {
        progressElRef.current.style.width = `${progress * 100}%`;
        if (tense !== prevTense || overlapping !== prevOverlapping) {
          progressElRef.current.className = tense
            ? PROGRESS_TENSE_CLASS
            : overlapping
              ? PROGRESS_OVERLAP_CLASS
              : PROGRESS_DRIFT_CLASS;
        }
      }

      if (reelBtnElRef.current && holding !== prevHolding) {
        reelBtnElRef.current.className = holding
          ? REEL_BTN_HELD_CLASS
          : REEL_BTN_IDLE_CLASS;
        prevHolding = holding;
      }

      prevOverlapping = overlapping;
      prevTense = tense;

      // 5. Win / snap transitions
      if (progress >= 1) {
        stopped = true;
        void finishCatch();
        return;
      }
      if (progress <= 0) {
        stopped = true;
        pointerHeldRef.current = false;
        keyHeldRef.current = false;
        setEscapeReason('snapped');
        setPhase('escaped');
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onWindowRelease = () => {
      pointerHeldRef.current = false;
    };
    const onWindowBlur = () => {
      pointerHeldRef.current = false;
      keyHeldRef.current = false;
    };

    window.addEventListener('pointerup', onWindowRelease);
    window.addEventListener('pointercancel', onWindowRelease);
    window.addEventListener('blur', onWindowBlur);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      stopped = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerup', onWindowRelease);
      window.removeEventListener('pointercancel', onWindowRelease);
      window.removeEventListener('blur', onWindowBlur);
      pointerHeldRef.current = false;
      keyHeldRef.current = false;
    };
  }, [
    phase,
    attempt.attemptId,
    attempt.catcherWidth,
    attempt.fishSpeed,
    attempt.fishPauseMs,
    attempt.fillRate,
    attempt.drainRate,
    attempt.sizeTier,
  ]);

  // Keyboard controls: Escape closes, Space/E hooks in bite, hold Space reels in reeling
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (isEditableTarget(e.target)) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      const isE = e.key === 'e' || e.key === 'E';

      if (phaseRef.current === 'bite' && !e.repeat && (isSpace || isE)) {
        e.preventDefault();
        handleHook();
      } else if (phaseRef.current === 'reeling' && isSpace) {
        e.preventDefault();
        if (!completingRef.current) {
          keyHeldRef.current = true;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const isSpace = e.code === 'Space' || e.key === ' ';
      if (isSpace) {
        keyHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleHook]);

  const isPremiumRod =
    attempt.rodId === 'starlight-rod' || attempt.rodId === 'sunbeam-rod';
  const clampedCatcherWidth = Math.min(0.56, Math.max(0.18, attempt.catcherWidth));
  const initialCatcherLeftPct =
    Math.min(Math.max(0, 1 - clampedCatcherWidth), INITIAL_CATCHER_LEFT) * 100;
  const catcherWidthPct = clampedCatcherWidth * 100;
  const rarityStyle = result ? RARITY_STYLES[result.species.rarity] : null;

  return (
    <div
      role="dialog"
      aria-label={spotLabel}
      className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[370px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-sky-300/30 bg-slate-900/94 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-extrabold text-white">
            🐟 {spotLabel}
          </span>
          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
              isPremiumRod
                ? 'border-amber-300/50 bg-amber-400/20 text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.22)]'
                : 'border-sky-300/25 bg-sky-400/10 text-sky-200'
            }`}
          >
            🎣 {attempt.rodName}
          </span>
          {attempt.hasLuckBoost && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-300/45 bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
              <Sparkles className="h-2.5 w-2.5" />
              +Luck
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close fishing"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Phase 1: Waiting */}
      {phase === 'waiting' && (
        <div className="space-y-2.5 py-1">
          <div className="relative h-2.5 overflow-hidden rounded-full border border-sky-300/20 bg-slate-950/80">
            <div className="h-full w-full animate-pulse bg-gradient-to-r from-sky-500/20 via-cyan-300/75 to-sky-500/20" />
          </div>
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold tracking-wide text-sky-200/90">
            <span className="inline-block h-1.5 w-1.5 animate-ping rounded-full bg-cyan-300" />
            Waiting…
          </div>
        </div>
      )}

      {/* Phase 2: Bite */}
      {phase === 'bite' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-7 w-7 animate-bounce items-center justify-center rounded-full border border-amber-300/70 bg-amber-400/25 text-base font-black text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.65)]">
              !
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-950/80 ring-1 ring-amber-300/25">
              <div
                ref={biteBarElRef}
                className="h-full w-full origin-left bg-gradient-to-r from-amber-400 to-yellow-200"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleHook}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.45)] transition hover:brightness-105 active:scale-[0.98]"
          >
            <span>Hook!</span>
            <kbd className="rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
              Space
            </kbd>
          </button>
        </div>
      )}

      {/* Phase 3: Reeling (Tug-of-War Struggle) */}
      {phase === 'reeling' && (
        <div className="space-y-2.5">
          {/* Water Track */}
          <div ref={trackElRef} className={TRACK_CALM_CLASS}>
            {/* Subtle water depth sheen */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-sky-400/10 via-transparent to-cyan-950/40" />
            <div className="pointer-events-none absolute inset-x-3 top-1/2 h-px bg-gradient-to-r from-transparent via-sky-300/20 to-transparent" />

            {/* Tension warning pulse wash (opacity toggled via ref when progress < 22%) */}
            <div
              ref={tensionWashElRef}
              style={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 animate-pulse bg-rose-500/20 transition-opacity duration-150"
            />

            {/* Player Catcher Bar */}
            <div
              ref={catcherElRef}
              data-fishing-catcher=""
              data-overlapping="true"
              style={{
                left: `${initialCatcherLeftPct}%`,
                width: `${catcherWidthPct}%`,
              }}
              className={CATCHER_OVERLAP_CLASS}
            >
              <div className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/30" />
            </div>

            {/* Living Fish Marker */}
            <div
              ref={fishElRef}
              data-fishing-fish=""
              style={{ left: `${INITIAL_FISH_POS * 100}%` }}
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            >
              <div ref={fishBubbleElRef} className={FISH_BUBBLE_OVERLAP_CLASS}>
                <span
                  ref={fishIconElRef}
                  className="inline-block select-none text-base leading-none"
                  style={{ transform: 'scaleX(-1)' }}
                >
                  🐟
                </span>
              </div>
            </div>
          </div>

          {/* Catch Progress Gauge */}
          <div className="h-2.5 overflow-hidden rounded-full border border-white/10 bg-slate-950/90">
            <div
              ref={progressElRef}
              data-fishing-progress=""
              style={{ width: `${INITIAL_PROGRESS * 100}%` }}
              className={PROGRESS_OVERLAP_CLASS}
            />
          </div>

          {/* Hold to Reel Control */}
          <button
            ref={reelBtnElRef}
            type="button"
            disabled={completing}
            onPointerDown={(e) => {
              if (completing) return;
              e.preventDefault();
              pointerHeldRef.current = true;
            }}
            onPointerUp={() => {
              pointerHeldRef.current = false;
            }}
            onPointerLeave={() => {
              pointerHeldRef.current = false;
            }}
            onPointerCancel={() => {
              pointerHeldRef.current = false;
            }}
            className={REEL_BTN_IDLE_CLASS}
          >
            <span>{completing ? 'Reeling…' : 'Hold to Reel'}</span>
            {!completing && (
              <kbd className="rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
                Space
              </kbd>
            )}
          </button>
        </div>
      )}

      {/* Phase 4: Catch Result */}
      {phase === 'result' && result && rarityStyle && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/60 p-2.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border text-2xl ${rarityStyle.badge}`}
            >
              {result.species.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-extrabold text-white">
                  {result.species.name}
                </span>
                {result.isNewDiscovery ? (
                  <span className="shrink-0 rounded-full bg-gradient-to-r from-amber-300 to-yellow-200 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.5)]">
                    NEW!
                  </span>
                ) : result.isNewRecord ? (
                  <span className="shrink-0 rounded-full bg-gradient-to-r from-sky-300 to-cyan-200 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-950 shadow-[0_0_10px_rgba(56,189,248,0.45)]">
                    PB!
                  </span>
                ) : null}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-white">
                  {result.sizeCm} cm
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${rarityStyle.pill}`}
                >
                  {rarityStyle.label}
                </span>
                {result.sizeTier === 'trophy' && (
                  <span className="rounded-full border border-amber-300/50 bg-amber-400/20 px-2 py-0.5 text-[11px] font-extrabold text-amber-200">
                    Trophy 🏆
                  </span>
                )}
                {result.sizeTier === 'big' && (
                  <span className="rounded-full border border-emerald-300/40 bg-emerald-400/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                    Big
                  </span>
                )}
                <span className="rounded-full border border-amber-300/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-amber-200">
                  +{result.granted} ☀
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onFishAgain}
              className="cursor-pointer rounded-2xl bg-sky-400 px-3 py-2 text-xs font-black text-slate-950 transition hover:bg-sky-300 active:scale-[0.98]"
            >
              Cast Again
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-2xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/20 hover:text-white active:scale-[0.98]"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Phase 5: Escaped */}
      {phase === 'escaped' && (
        <div className="space-y-3">
          <div className="flex items-center justify-center rounded-2xl border border-slate-700/70 bg-slate-950/60 py-3">
            <span className="rounded-full border border-slate-500/40 bg-slate-800/80 px-3 py-1 text-xs font-bold text-slate-300">
              {escapeReason === 'snapped' ? 'Line snapped!' : 'Got away!'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onFishAgain}
              className="cursor-pointer rounded-2xl bg-sky-400 px-3 py-2 text-xs font-black text-slate-950 transition hover:bg-sky-300 active:scale-[0.98]"
            >
              Cast Again
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-2xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/20 hover:text-white active:scale-[0.98]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
