import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpeciesDef, SpeciesRarity } from '@shared/codex';
import { Sparkles, X } from 'lucide-react';
import { soundEngine } from '../audio/chimes';

export interface FishingAttemptInfo {
  attemptId: string;
  hitsNeeded: number;
  zoneWidth: number;
  barSpeed: number;
  hasLuckBoost: boolean;
}

export interface FishingCatchResult {
  species: SpeciesDef;
  isNewDiscovery: boolean;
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

const WAIT_MIN_MS = 1100;
const WAIT_RANGE_MS = 700;
const BITE_WINDOW_MS = 2400;
const MAX_MISSES = 3;
const HIT_TOLERANCE = 0.025;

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

function pickZoneCenter(zoneWidth: number, prevCenter?: number): number {
  const half = Math.min(0.42, Math.max(0.05, zoneWidth / 2));
  const min = Math.min(0.5, half + 0.08);
  const max = Math.max(0.5, 1 - half - 0.08);
  if (max <= min) return 0.5;

  let next = min + Math.random() * (max - min);
  if (prevCenter !== undefined && max - min > 0.14) {
    for (let i = 0; i < 6; i += 1) {
      if (Math.abs(next - prevCenter) >= 0.14) break;
      next = min + Math.random() * (max - min);
    }
  }
  return next;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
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
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [zoneCenter, setZoneCenter] = useState(() => pickZoneCenter(attempt.zoneWidth));
  const [completing, setCompleting] = useState(false);
  const [result, setResult] = useState<FishingCatchResult | null>(null);
  const [flash, setFlash] = useState<'hit' | 'miss' | null>(null);

  const posRef = useRef(0);
  const hitsRef = useRef(0);
  const missesRef = useRef(0);
  const zoneCenterRef = useRef(zoneCenter);
  const completingRef = useRef(false);
  const activeAttemptIdRef = useRef(attempt.attemptId);
  const flashTimerRef = useRef<number | null>(null);
  const cursorElRef = useRef<HTMLDivElement | null>(null);
  const biteBarElRef = useRef<HTMLDivElement | null>(null);

  const onBiteRef = useRef(onBiteStateChange);
  onBiteRef.current = onBiteStateChange;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const triggerFlash = useCallback((kind: 'hit' | 'miss') => {
    setFlash(kind);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlash(null);
      flashTimerRef.current = null;
    }, kind === 'miss' ? 260 : 200);
  }, []);

  // Reset attempt state and start bobber wait whenever a new attempt arrives
  useEffect(() => {
    activeAttemptIdRef.current = attempt.attemptId;
    const initialCenter = pickZoneCenter(attempt.zoneWidth);
    posRef.current = 0;
    hitsRef.current = 0;
    missesRef.current = 0;
    zoneCenterRef.current = initialCenter;
    completingRef.current = false;

    setPhase('waiting');
    setHits(0);
    setMisses(0);
    setZoneCenter(initialCenter);
    setCompleting(false);
    setResult(null);
    setFlash(null);

    soundEngine.playCastSplash();

    const waitMs = WAIT_MIN_MS + Math.random() * WAIT_RANGE_MS;
    const waitTimer = window.setTimeout(() => {
      if (activeAttemptIdRef.current === attempt.attemptId) {
        setPhase('bite');
      }
    }, waitMs);

    return () => {
      window.clearTimeout(waitTimer);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
  }, [attempt.attemptId, attempt.zoneWidth]);

  // Sync bobber biting animation on canvas ONLY when biting state flips during active phases
  const prevBitingRef = useRef(false);
  useEffect(() => {
    const biting = phase === 'bite';
    if (biting !== prevBitingRef.current) {
      prevBitingRef.current = biting;
      if (phase === 'bite' || phase === 'reeling') {
        onBiteRef.current(biting);
      }
    }
  }, [phase]);

  // Bite window countdown (2.4s generous hook window)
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
      setPhase((curr) => (curr === 'bite' ? 'escaped' : curr));
    }, BITE_WINDOW_MS);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(expireTimer);
    };
  }, [phase]);

  // Smooth 60fps triangle-wave cursor oscillation during reeling
  useEffect(() => {
    if (phase !== 'reeling' || completing) return;

    const startedAt = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsedSec = (now - startedAt) / 1000;
      const cycle = (elapsedSec * attempt.barSpeed) % 1;
      const pos = cycle < 0.5 ? cycle * 2 : (1 - cycle) * 2;
      posRef.current = pos;
      if (cursorElRef.current) {
        cursorElRef.current.style.left = `${pos * 100}%`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase, completing, attempt.barSpeed]);

  const handleHook = useCallback(() => {
    if (phase !== 'bite') return;
    const startCenter = pickZoneCenter(attempt.zoneWidth);
    posRef.current = 0;
    zoneCenterRef.current = startCenter;
    setZoneCenter(startCenter);
    setPhase('reeling');
  }, [phase, attempt.zoneWidth]);

  const handleReel = useCallback(async () => {
    if (phase !== 'reeling' || completingRef.current) return;

    const pos = posRef.current;
    const isHit = Math.abs(pos - zoneCenterRef.current) <= attempt.zoneWidth / 2 + HIT_TOLERANCE;

    if (isHit) {
      const nextHits = hitsRef.current + 1;
      hitsRef.current = nextHits;
      setHits(nextHits);
      triggerFlash('hit');
      soundEngine.playEmoteChime();

      if (nextHits >= attempt.hitsNeeded) {
        completingRef.current = true;
        setCompleting(true);
        const attemptId = attempt.attemptId;
        const perfect = missesRef.current === 0;
        try {
          const catchResult = await onCompleteRef.current(attemptId, perfect);
          if (activeAttemptIdRef.current !== attemptId) return;
          if (catchResult) {
            soundEngine.playCatchFanfare();
            setResult(catchResult);
            setPhase('result');
          } else {
            setPhase('escaped');
          }
        } catch {
          if (activeAttemptIdRef.current !== attemptId) return;
          setPhase('escaped');
        } finally {
          if (activeAttemptIdRef.current === attemptId) {
            completingRef.current = false;
            setCompleting(false);
          }
        }
      } else {
        const nextCenter = pickZoneCenter(attempt.zoneWidth, zoneCenterRef.current);
        zoneCenterRef.current = nextCenter;
        setZoneCenter(nextCenter);
      }
      return;
    }

    const nextMisses = missesRef.current + 1;
    missesRef.current = nextMisses;
    setMisses(nextMisses);
    triggerFlash('miss');
    if (nextMisses >= MAX_MISSES) {
      setPhase('escaped');
    }
  }, [phase, attempt.attemptId, attempt.hitsNeeded, attempt.zoneWidth, triggerFlash]);

  // Keyboard shortcuts: Escape closes, Space (or E in bite) hooks/reels
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.repeat || isEditableTarget(e.target)) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      const isE = e.key === 'e' || e.key === 'E';

      if (phase === 'bite' && (isSpace || isE)) {
        e.preventDefault();
        handleHook();
      } else if (phase === 'reeling' && isSpace) {
        e.preventDefault();
        void handleReel();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleHook, handleReel]);

  const zoneLeftPct = Math.max(0, (zoneCenter - attempt.zoneWidth / 2) * 100);
  const zoneWidthPct = Math.min(100, attempt.zoneWidth * 100);
  const rarityStyle = result ? RARITY_STYLES[result.species.rarity] : null;

  return (
    <div
      role="dialog"
      aria-label={spotLabel}
      className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[340px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-sky-300/30 bg-slate-900/94 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-extrabold text-white">
            🐟 {spotLabel}
          </span>
          {attempt.hasLuckBoost && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-300/45 bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-200">
              <Sparkles className="h-3 w-3" />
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
            <div className="h-full w-full animate-pulse bg-gradient-to-r from-sky-500/20 via-cyan-400/75 to-sky-500/20" />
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

      {/* Phase 3: Reeling */}
      {phase === 'reeling' && (
        <div className="space-y-2.5">
          <div
            className={`relative h-7 overflow-hidden rounded-full border bg-slate-950/80 transition-colors duration-150 ${
              flash === 'miss'
                ? 'border-rose-400/90 ring-2 ring-rose-500/50'
                : flash === 'hit'
                  ? 'border-emerald-300/90 ring-2 ring-emerald-400/45'
                  : 'border-white/15'
            }`}
          >
            {/* Sweet-spot zone */}
            <div
              style={{ left: `${zoneLeftPct}%`, width: `${zoneWidthPct}%` }}
              className="absolute inset-y-0 border-x border-emerald-200/80 bg-gradient-to-r from-emerald-400/55 via-amber-300/75 to-emerald-400/55 shadow-[0_0_16px_rgba(52,211,153,0.55)] transition-[left] duration-150 ease-out"
            >
              <div className="absolute inset-y-1 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-white/70" />
            </div>

            {/* Miss red wash */}
            {flash === 'miss' && (
              <div className="pointer-events-none absolute inset-0 bg-rose-500/25" />
            )}

            {/* 60fps cursor marker */}
            <div
              ref={cursorElRef}
              className="pointer-events-none absolute inset-y-0.5 left-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.95)]"
            />
          </div>

          {/* Progress pips & remaining misses */}
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1">
                {Array.from({ length: attempt.hitsNeeded }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full transition-all ${
                      i < hits
                        ? 'scale-110 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                        : 'bg-white/15'
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs font-bold tabular-nums text-emerald-200">
                {hits}/{attempt.hitsNeeded}
              </span>
            </div>

            <div className="flex items-center gap-1" aria-label={`Attempts left ${MAX_MISSES - misses}`}>
              {Array.from({ length: MAX_MISSES }).map((_, i) => {
                const intact = i < MAX_MISSES - misses;
                return (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-full transition-colors ${
                      intact ? 'bg-sky-300/80' : 'bg-rose-500/45'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={completing}
            onClick={() => void handleReel()}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-4 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-emerald-950/50 transition hover:brightness-105 active:scale-[0.98] disabled:cursor-default disabled:opacity-65"
          >
            <span>{completing ? 'Reeling…' : 'Reel!'}</span>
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
                {result.isNewDiscovery && (
                  <span className="shrink-0 rounded-full bg-gradient-to-r from-amber-300 to-yellow-200 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.5)]">
                    NEW!
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${rarityStyle.pill}`}
                >
                  {rarityStyle.label}
                </span>
                <span className="rounded-full border border-amber-300/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-200">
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
              Fish Again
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
              Slipped away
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
