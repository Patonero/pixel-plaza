import { useEffect, useState } from 'react';
import {
  DIFFICULTY_MODIFIERS,
  DUNGEON_DEFS,
  DUNGEON_IDS,
  getCombatGearDef,
  type CombatProgressionState,
  type DifficultyId,
  type DungeonId,
} from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { getPocketItemDef, isValidPocketItemId } from '@shared/economy';
import type { PartyDungeonPromptState } from '@shared/protocol';
import { Check, Swords, Users, X } from 'lucide-react';

export interface DungeonGateModalProps {
  combatProgress: CombatProgressionState | null;
  pendingDungeonPrompt?: PartyDungeonPromptState | null;
  onEnterDungeon: (dungeonId: DungeonId, difficulty: DifficultyId) => void;
  onJoinPartyDungeon?: (instanceId: string) => void;
  onClose: () => void;
}

function getClearCount(
  clears: Record<string, number> | undefined,
  dungeonId: DungeonId
): number {
  if (!clears) return 0;
  if (typeof clears[dungeonId] === 'number') return clears[dungeonId]!;
  let total = 0;
  const prefix = `${dungeonId}:`;
  for (const [key, count] of Object.entries(clears)) {
    if (key.startsWith(prefix) && typeof count === 'number') total += count;
  }
  return total;
}

export function DungeonGateModal({
  combatProgress,
  pendingDungeonPrompt,
  onEnterDungeon,
  onJoinPartyDungeon,
  onClose,
}: DungeonGateModalProps) {
  const [cryptDifficulty, setCryptDifficulty] = useState<DifficultyId>('normal');
  const maxPlayers = Math.max(1, Math.floor(COMBAT_TUNING.party.maxSize));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const unlockedGear = new Set(combatProgress?.unlockedGearIds ?? []);
  const unlockedTitles = new Set(combatProgress?.titles ?? []);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Adventure Gate"
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-sky-300/20 bg-slate-900/95 shadow-2xl shadow-black/65 backdrop-blur-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-400/15 text-base ring-1 ring-sky-300/30">
              ⚔️
            </span>
            <h2 className="text-sm font-extrabold tracking-tight text-white">
              Adventure Gate
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold tabular-nums text-slate-200">
              <Users className="h-3 w-3 text-sky-300" />
              <span>1–{maxPlayers}p</span>
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tier Cards */}
        <div className="space-y-3 p-4">
          {pendingDungeonPrompt && onJoinPartyDungeon && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Swords className="h-4 w-4 shrink-0 text-emerald-300" />
                <span className="truncate text-xs font-extrabold text-white">
                  {pendingDungeonPrompt.dungeonName}
                </span>
                {pendingDungeonPrompt.difficulty === 'starlit-hard' && (
                  <span className="shrink-0 rounded-full bg-violet-500/30 px-2 py-0.5 text-[10px] font-extrabold text-violet-200 ring-1 ring-violet-300/40">
                    ★ Hard
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onJoinPartyDungeon(pendingDungeonPrompt.instanceId)}
                className="shrink-0 cursor-pointer rounded-xl bg-emerald-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-300"
              >
                Join
              </button>
            </div>
          )}
          {DUNGEON_IDS.map((dungeonId) => {
            const def = DUNGEON_DEFS[dungeonId];
            const isTier3 = def.defaultDifficulty === 'starlit-hard';
            const difficulty: DifficultyId = isTier3 ? 'starlit-hard' : cryptDifficulty;
            const clearCount = getClearCount(combatProgress?.clears, dungeonId);
            const sunbeamReward = isTier3
              ? def.clearSunbeams
              : Math.round(
                  def.clearSunbeams * DIFFICULTY_MODIFIERS[difficulty].rewardSunbeamsMult
                );
            const rewardItem =
              def.rewardItemId && isValidPocketItemId(def.rewardItemId)
                ? getPocketItemDef(def.rewardItemId)
                : null;
            const titleUnlocked = unlockedTitles.has(def.rewardTitle);

            return (
              <div
                key={def.id}
                className={`rounded-2xl border p-3.5 transition ${
                  isTier3
                    ? 'border-violet-400/30 bg-gradient-to-br from-violet-950/55 via-slate-900/90 to-slate-950/90'
                    : 'border-sky-400/25 bg-gradient-to-br from-sky-950/45 via-slate-900/90 to-slate-950/90'
                }`}
              >
                {/* Title & Tier Badges */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                          isTier3
                            ? 'bg-violet-400/20 text-violet-200 ring-1 ring-violet-300/35'
                            : 'bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/35'
                        }`}
                      >
                        {def.tierLabel.replace(/1–\d+p/, `1–${maxPlayers}p`)}
                      </span>
                      {clearCount > 0 && (
                        <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-emerald-200 ring-1 ring-emerald-300/35">
                          ✓ {clearCount} {clearCount === 1 ? 'Clear' : 'Clears'}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-extrabold text-white">
                      {def.name}
                    </h3>
                  </div>

                  {/* Difficulty Toggle (Tier 2) or Badge (Tier 3) */}
                  {!isTier3 ? (
                    <div className="inline-flex shrink-0 rounded-full border border-white/10 bg-slate-950/80 p-0.5 text-[10px] font-extrabold">
                      <button
                        type="button"
                        onClick={() => setCryptDifficulty('normal')}
                        className={`cursor-pointer rounded-full px-2.5 py-1 transition ${
                          cryptDifficulty === 'normal'
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Normal
                      </button>
                      <button
                        type="button"
                        onClick={() => setCryptDifficulty('starlit-hard')}
                        className={`cursor-pointer rounded-full px-2.5 py-1 transition ${
                          cryptDifficulty === 'starlit-hard'
                            ? 'bg-violet-500 text-white shadow-[0_0_10px_rgba(168,85,247,0.45)]'
                            : 'text-slate-400 hover:text-violet-200'
                        }`}
                      >
                        Starlit Hard ★
                      </button>
                    </div>
                  ) : (
                    <span className="shrink-0 rounded-full border border-violet-300/40 bg-violet-500/25 px-2.5 py-1 text-[10px] font-extrabold text-violet-100">
                      Starlit Hard ★
                    </span>
                  )}
                </div>

                {/* Reward Pills */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-amber-300/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-amber-200">
                    +{sunbeamReward} ☀
                  </span>

                  {def.rewardGearIds.map((gearId) => {
                    const gear = getCombatGearDef(gearId);
                    if (!gear) return null;
                    const owned = unlockedGear.has(gear.id);
                    return (
                      <span
                        key={gear.id}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                          owned
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/15 bg-white/8 text-slate-100'
                        }`}
                      >
                        <span>{gear.emoji}</span>
                        <span>{gear.name}</span>
                        {owned && <Check className="h-3 w-3 text-emerald-300" />}
                      </span>
                    );
                  })}

                  {rewardItem && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-bold text-amber-100">
                      <span>{rewardItem.emoji}</span>
                      <span>{rewardItem.name}</span>
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                      titleUnlocked
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-violet-300/30 bg-violet-500/15 text-violet-200'
                    }`}
                  >
                    <span>★ {def.rewardTitle}</span>
                    {titleUnlocked && <Check className="h-3 w-3 text-emerald-300" />}
                  </span>
                </div>

                {/* Action */}
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onEnterDungeon(def.id, difficulty)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                      isTier3 || difficulty === 'starlit-hard'
                        ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/25 hover:bg-violet-400'
                        : 'bg-sky-400 text-slate-950 shadow-lg shadow-sky-400/25 hover:bg-sky-300'
                    }`}
                  >
                    <Swords className="h-3.5 w-3.5" />
                    <span>Enter</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
