import { useEffect, useRef, useState } from 'react';
import {
  BREW_RECIPES,
  BREW_STIR_COOLDOWN_MS,
  getBrewRecipeDef,
  type BrewRecipeId,
  type BrewStationState,
} from '@shared/activities';
import type { InteractiveProp } from '@shared/world';
import { Sparkles, X } from 'lucide-react';

export interface BrewOverlayProps {
  prop: InteractiveProp;
  activeBrew: BrewStationState | null;
  selfConnectionId: string | null;
  onStartBrew: (propId: string, recipeId: BrewRecipeId) => void;
  onStir: (propId: string) => void;
  onClose: () => void;
}

function calcBrewProgress(readyAt: number, durationMs: number): number {
  if (durationMs <= 0) return 1;
  const raw = 1 - (readyAt - Date.now()) / durationMs;
  return Math.min(1, Math.max(0.04, raw));
}

export function BrewOverlay({
  prop,
  activeBrew,
  selfConnectionId,
  onStartBrew,
  onStir,
  onClose,
}: BrewOverlayProps) {
  const [stirCooldown, setStirCooldown] = useState(false);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Escape closes overlay
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Reset local stir cooldown when brew finishes or a new brew begins
  const brewStartedAt = activeBrew?.startedAt ?? null;
  useEffect(() => {
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
    setStirCooldown(false);
    return () => {
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = null;
      }
    };
  }, [brewStartedAt, prop.id]);

  // Smooth 60fps progress bar via rAF on ref (zero 60fps React re-renders)
  const readyAt = activeBrew?.readyAt ?? null;
  const durationMs = activeBrew?.durationMs ?? null;
  useEffect(() => {
    if (readyAt === null || durationMs === null) return;
    let rafId = 0;

    const tick = () => {
      const pct = calcBrewProgress(readyAt, durationMs);
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${pct * 100}%`;
      }
      if (pct < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();
    return () => window.cancelAnimationFrame(rafId);
  }, [readyAt, durationMs]);

  const handleStirClick = () => {
    if (stirCooldown || !activeBrew) return;
    onStir(prop.id);
    setStirCooldown(true);
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current);
    }
    cooldownTimerRef.current = window.setTimeout(() => {
      cooldownTimerRef.current = null;
      setStirCooldown(false);
    }, BREW_STIR_COOLDOWN_MS);
  };

  const activeRecipe = activeBrew ? getBrewRecipeDef(activeBrew.recipeId) : null;
  const isHost = Boolean(
    activeBrew && selfConnectionId && selfConnectionId === activeBrew.hostConnectionId
  );
  const initialProgressPct =
    activeBrew ? calcBrewProgress(activeBrew.readyAt, activeBrew.durationMs) * 100 : 4;

  return (
    <div
      role="dialog"
      aria-label={prop.label}
      className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[360px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-amber-300/30 bg-slate-900/94 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="truncate text-sm font-extrabold text-white">
          ☕ {prop.label}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close brewing"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Idle: Recipe Picker */}
      {!activeBrew ? (
        <div className="space-y-2">
          {BREW_RECIPES.map((recipe) => (
            <div
              key={recipe.id}
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-slate-950/65 px-2.5 py-2 transition hover:border-white/20"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-lg"
                  style={{
                    borderColor: `${recipe.accentColor}55`,
                    backgroundColor: `${recipe.accentColor}1c`,
                  }}
                >
                  {recipe.emoji}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-extrabold text-white">
                    {recipe.name}
                  </div>
                  <span
                    className="mt-0.5 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      borderColor: `${recipe.accentColor}50`,
                      backgroundColor: `${recipe.accentColor}1a`,
                      color: recipe.accentColor,
                    }}
                  >
                    {recipe.buffLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartBrew(prop.id, recipe.id)}
                className="shrink-0 cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 shadow-md shadow-amber-950/40 transition hover:bg-amber-300 active:scale-[0.97]"
              >
                Brew
              </button>
            </div>
          ))}
        </div>
      ) : (
        /* Active Brewing */
        activeRecipe && (
          <div className="space-y-3">
            {/* Recipe + Host/Helper Pills */}
            <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-base"
                    style={{
                      borderColor: `${activeRecipe.accentColor}55`,
                      backgroundColor: `${activeRecipe.accentColor}1c`,
                    }}
                  >
                    {activeRecipe.emoji}
                  </span>
                  <span className="truncate text-xs font-extrabold text-white">
                    {activeRecipe.name}
                  </span>
                </div>
                <span
                  className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    borderColor: `${activeRecipe.accentColor}50`,
                    backgroundColor: `${activeRecipe.accentColor}1a`,
                    color: activeRecipe.accentColor,
                  }}
                >
                  {activeRecipe.buffLabel}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                  Host: {activeBrew.hostName}
                </span>
                {activeBrew.helperNames.length > 0 && (
                  <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-emerald-300/45 bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                    +{activeBrew.helperNames.length}{' '}
                    {activeBrew.helperNames.length === 1 ? 'Helper' : 'Helpers'}
                    <span className="truncate text-emerald-100/85">
                      · {activeBrew.helperNames.join(', ')}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Smooth 60fps Progress Bar */}
            <div className="h-2.5 overflow-hidden rounded-full border border-white/10 bg-slate-950/90">
              <div
                ref={progressBarRef}
                data-brew-progress=""
                style={{
                  width: `${initialProgressPct}%`,
                  backgroundColor: activeRecipe.accentColor,
                }}
                className="h-full rounded-full shadow-[0_0_12px_rgba(251,191,36,0.5)]"
              />
            </div>

            {/* Tactile Stir / Help Stir Action */}
            <button
              type="button"
              disabled={stirCooldown}
              onClick={handleStirClick}
              className={`flex w-full cursor-pointer select-none items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-black text-slate-950 transition active:scale-[0.98] disabled:cursor-default disabled:opacity-65 ${
                isHost
                  ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.35)] hover:brightness-105'
                  : 'bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 shadow-[0_0_22px_rgba(52,211,153,0.45)] hover:brightness-105'
              }`}
            >
              {!stirCooldown && !isHost && <Sparkles className="h-4 w-4" />}
              <span>
                {stirCooldown ? 'Stirring…' : isHost ? 'Stir!' : 'Help Stir!'}
              </span>
            </button>
          </div>
        )
      )}
    </div>
  );
}
