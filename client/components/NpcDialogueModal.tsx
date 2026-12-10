import { useEffect } from 'react';
import {
  TREAT_GIFT_COST,
  getPocketItemDef,
  type ErrandDef,
  type TreatKind,
} from '@shared/economy';
import type { PlayerState } from '@shared/protocol';
import { CheckCircle2, Circle, ScrollText, X } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

export interface NpcDialogueModalProps {
  npc: PlayerState;
  errand: ErrandDef | null;
  isErrandActive: boolean;
  isErrandCompleted: boolean;
  errandProgress: number;
  sunbeams?: number;
  onAcceptErrand: (errandId: string) => void;
  onOpenQuestJournal: () => void;
  onGiftTreat?: (treat: TreatKind) => void;
  onClose: () => void;
}

export function NpcDialogueModal({
  npc,
  errand,
  isErrandActive,
  isErrandCompleted,
  errandProgress,
  sunbeams,
  onAcceptErrand,
  onOpenQuestJournal,
  onGiftTreat,
  onClose,
}: NpcDialogueModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const canAffordTreat = (sunbeams ?? 0) >= TREAT_GIFT_COST;
  const rewardItem = errand ? getPocketItemDef(errand.rewardItemId) : null;
  const roleText = npc.statusText?.trim() || '';
  const displayProgress = errand
    ? isErrandCompleted
      ? errand.objective.targetCount
      : isErrandActive
        ? errandProgress
        : 0
    : 0;

  return (
    <div className="pointer-events-auto fixed bottom-24 left-1/2 z-30 w-[420px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-amber-300/30 bg-slate-900/95 p-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400/12 ring-1 ring-amber-300/40">
            <AvatarPortrait
              avatarId={npc.avatarId}
              avatarCustom={npc.avatarCustom}
              size={48}
            />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-white">{npc.username}</h2>
            {roleText && (
              <p className="truncate text-xs font-medium text-amber-200/85">{roleText}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onGiftTreat && (
            <button
              type="button"
              disabled={!canAffordTreat}
              onClick={() => onGiftTreat('cocoa')}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                canAffordTreat
                  ? 'cursor-pointer border-amber-300/35 bg-amber-400/12 text-amber-200 hover:bg-amber-400/22'
                  : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
              }`}
            >
              Gift ☕ {TREAT_GIFT_COST}☀
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialogue"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      {errand && rewardItem ? (
        <div className="mt-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              <ScrollText className="h-3 w-3" />
              Quest
            </span>
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 tabular-nums text-amber-200">
                +{errand.rewardSunbeams} ☀
              </span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-slate-100">
                {rewardItem.emoji} {rewardItem.name}
              </span>
            </div>
          </div>

          <h3 className="text-base font-extrabold tracking-tight text-white">{errand.title}</h3>

          <blockquote className="rounded-2xl border border-amber-300/20 bg-amber-400/[0.08] px-3.5 py-2.5 text-[13px] italic leading-relaxed text-amber-50/95">
            “{errand.promptLine}”
          </blockquote>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/55 px-3 py-2 text-xs font-semibold text-white">
            <span className="inline-flex items-center gap-2">
              {isErrandCompleted ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-amber-300" />
              )}
              <span>{errand.chipLabel}</span>
            </span>
            <span className="tabular-nums text-amber-200">
              {displayProgress}/{errand.objective.targetCount}
            </span>
          </div>

          <div>
            {isErrandCompleted ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200">
                Completed ✓
              </span>
            ) : isErrandActive ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuestJournal();
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25"
              >
                <ScrollText className="h-3.5 w-3.5" />
                View Quest
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onAcceptErrand(errand.id);
                  onClose();
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/15 transition hover:bg-amber-300"
              >
                Accept Quest
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3.5 space-y-3">
          <blockquote className="rounded-2xl border border-amber-300/20 bg-amber-400/[0.08] px-3.5 py-3 text-[13px] italic leading-relaxed text-amber-50/95">
            “{npc.lastMessage?.text || 'Lovely day to hang out here!'}”
          </blockquote>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-white/10 px-4 py-1.5 text-xs font-bold text-slate-100 transition hover:bg-white/20"
            >
              Goodbye
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
