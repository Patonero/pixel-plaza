import { useEffect, useRef, useState } from 'react';
import {
  COMBAT_STANCES,
  STANCE_IDS,
  WEAPON_ABILITIES,
  createDefaultCombatBuild,
  getMasteryProgress,
  getMasteryRank,
  getWeaponAbilityOptions,
  getWeaponArchetype,
  isAbilityUnlocked,
  validateCombatBuild,
  type CombatBuild,
  type CombatProgressionState,
  type StanceId,
} from '@shared/combat';
import { describeAbility } from '@shared/combatTuning';
import { ArrowLeftRight, Lock, X } from 'lucide-react';

export interface ArmoryModalProps {
  combatProgress: CombatProgressionState | null;
  onSave: (build: CombatBuild) => void;
  onClose: () => void;
}

const SLOT_KEYS = ['Q', 'R'] as const;

export function cloneBuild(build: CombatBuild): CombatBuild {
  return {
    weapons: [build.weapons[0], build.weapons[1]],
    abilities: Object.fromEntries(
      STANCE_IDS.map((s) => [s, [...(build.abilities[s] ?? [null, null])]])
    ) as CombatBuild['abilities'],
  };
}

export function buildsEqual(a: CombatBuild, b: CombatBuild): boolean {
  if (a.weapons[0] !== b.weapons[0] || a.weapons[1] !== b.weapons[1]) return false;
  for (const s of STANCE_IDS) {
    const sa = a.abilities[s];
    const sb = b.abilities[s];
    if ((sa?.[0] ?? null) !== (sb?.[0] ?? null) || (sa?.[1] ?? null) !== (sb?.[1] ?? null)) {
      return false;
    }
  }
  return true;
}

export function equipWeaponInSlot(build: CombatBuild, slot: 0 | 1, stance: StanceId): CombatBuild {
  if (build.weapons[slot] === stance) return build;
  const next = cloneBuild(build);
  if (next.weapons[1 - slot] === stance) {
    next.weapons[1 - slot] = next.weapons[slot];
  }
  next.weapons[slot] = stance;
  return next;
}

export function swapWeaponSlots(build: CombatBuild): CombatBuild {
  const next = cloneBuild(build);
  next.weapons = [build.weapons[1], build.weapons[0]];
  return next;
}

export function assignAbilityKey(
  build: CombatBuild,
  stance: StanceId,
  abilityId: string,
  key: 0 | 1,
  masteryXp: Partial<Record<StanceId, number>>
): CombatBuild {
  const options = getWeaponAbilityOptions(stance);
  const target = options.find((a) => a.id === abilityId);
  if (!target || !isAbilityUnlocked(target, masteryXp)) return build;

  const unlockedCount = options.filter((a) => isAbilityUnlocked(a, masteryXp)).length;
  // Rank-1 guard: when only 1 ability is unlocked, R is locked and must not falsely dirty the draft.
  if (key === 1 && unlockedCount < 2) return build;

  const cur = build.abilities[stance];
  if (cur[key] === abilityId) return build;

  const next = cloneBuild(build);
  const slots = next.abilities[stance];
  const other = (1 - key) as 0 | 1;
  if (slots[other] === abilityId) {
    const prevKeyId = slots[key];
    slots[key] = abilityId;
    slots[other] = prevKeyId;
  } else {
    slots[key] = abilityId;
  }
  return next;
}

export function ArmoryModal({ combatProgress, onSave, onClose }: ArmoryModalProps) {
  const savedBuild = combatProgress?.loadout.build ?? createDefaultCombatBuild();
  const [draft, setDraft] = useState<CombatBuild>(() => cloneBuild(savedBuild));
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [saving, setSaving] = useState(false);
  const progressAtSave = useRef<CombatProgressionState | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Close when the server pushes the saved progress
  useEffect(() => {
    if (saving && combatProgress !== progressAtSave.current) onClose();
  }, [saving, combatProgress, onClose]);

  // A rejected save sends only an error toast: re-enable Save after a short wait
  useEffect(() => {
    if (!saving) return;
    const t = window.setTimeout(() => setSaving(false), 2500);
    return () => window.clearTimeout(t);
  }, [saving]);

  const masteryXp: Partial<Record<StanceId, number>> = combatProgress?.masteryXp ?? {};
  const error = validateCombatBuild(draft, masteryXp);
  const dirty = !buildsEqual(draft, savedBuild);

  const activeStance = draft.weapons[activeSlot];
  const activeDef = COMBAT_STANCES[activeStance];
  const activeAbilitySlots = draft.abilities[activeStance];
  const activeOptions = getWeaponAbilityOptions(activeStance);
  const activeUnlockedCount = activeOptions.filter((a) => isAbilityUnlocked(a, masteryXp)).length;
  const activeProgress = getMasteryProgress(masteryXp[activeStance] ?? 0);

  const handleEquip = (stance: StanceId) =>
    setDraft((prev) => equipWeaponInSlot(prev, activeSlot, stance));

  const handleSwapSlots = () => setDraft((prev) => swapWeaponSlots(prev));

  const handleAssignKey = (abilityId: string, key: 0 | 1) =>
    setDraft((prev) => assignAbilityKey(prev, activeStance, abilityId, key, masteryXp));

  const handleReset = () => setDraft(cloneBuild(savedBuild));

  const handleSave = () => {
    if (!dirty || error || saving) return;
    progressAtSave.current = combatProgress;
    setSaving(true);
    onSave(draft);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Armory"
        className="flex max-h-[calc(100vh-32px)] w-full max-w-[740px] flex-col overflow-hidden rounded-2xl border border-[#2d3348] bg-[#171a24]/95 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-md"
      >
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#2d3348] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2d3348] bg-[#1e2230] text-base">
              ⚔️
            </span>
            <h2 className="text-base font-bold tracking-tight text-white">Armory</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Armory"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#2d3348] bg-[#1e2230] text-slate-300 transition hover:border-[#3d4561] hover:bg-[#282e42] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Loadout Header Strip */}
        <div className="shrink-0 border-b border-[#2d3348] bg-[#141720]/60 px-5 py-3.5">
          <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center">
            {([0, 1] as const).map((slot) => {
              const stance = draft.weapons[slot];
              const def = COMBAT_STANCES[stance];
              const rank = getMasteryRank(masteryXp[stance] ?? 0);
              const slots = draft.abilities[stance];
              const qAbility = slots[0] ? WEAPON_ABILITIES[slots[0]] : undefined;
              const rAbility = slots[1] ? WEAPON_ABILITIES[slots[1]] : undefined;
              const unlockedCount = getWeaponAbilityOptions(stance).filter((a) =>
                isAbilityUnlocked(a, masteryXp)
              ).length;
              const isEditing = activeSlot === slot;

              const slotCard = (
                <button
                  key={slot}
                  type="button"
                  data-armory-slot={slot}
                  aria-pressed={isEditing}
                  onClick={() => setActiveSlot(slot)}
                  className={`flex flex-1 cursor-pointer flex-col gap-1.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                    isEditing
                      ? 'border-[#f5c518]/80 bg-[#f5c518]/[0.08] ring-1 ring-[#f5c518]/25'
                      : 'border-[#2d3348] bg-[#1e2230] hover:border-[#3d4561] hover:bg-[#24293a]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold ${
                          slot === 0
                            ? isEditing
                              ? 'bg-[#f5c518] text-[#11131a]'
                              : 'border border-[#3d4561] bg-[#141720] text-slate-300'
                            : 'border border-[#60a5fa]/50 bg-[#60a5fa]/20 text-[#60a5fa]'
                        }`}
                      >
                        {slot + 1}
                      </span>
                      <span className="text-sm leading-none">{def.emoji}</span>
                      <span className="truncate text-sm font-bold capitalize text-white">
                        {getWeaponArchetype(stance)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-md bg-[#141720] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-300">
                        R{rank}
                      </span>
                      {isEditing && (
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f5c518]">
                          Editing
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 truncate text-[11px] text-slate-300">
                    <span className="font-bold text-[#f5c518]">Q</span>
                    <span className="truncate">
                      {qAbility ? `${qAbility.emoji} ${qAbility.name}` : 'Empty'}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="font-bold text-slate-400">R</span>
                    <span className={`truncate ${unlockedCount < 2 ? 'text-slate-500' : ''}`}>
                      {unlockedCount < 2
                        ? 'Locked'
                        : rAbility
                          ? `${rAbility.emoji} ${rAbility.name}`
                          : 'Empty'}
                    </span>
                  </div>
                </button>
              );

              if (slot === 0) {
                return (
                  <div key="slot-0-group" className="contents">
                    {slotCard}
                    <button
                      type="button"
                      onClick={handleSwapSlots}
                      aria-label="Swap weapon slots"
                      title="Swap Slot 1 & Slot 2"
                      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center self-center rounded-full border border-[#2d3348] bg-[#1e2230] text-slate-300 transition hover:border-[#f5c518]/60 hover:bg-[#24293a] hover:text-[#f5c518]"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </button>
                  </div>
                );
              }
              return slotCard;
            })}
          </div>
        </div>

        {/* Two-Column Master–Detail Workspace */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* Left Weapon Rail */}
          <div className="flex shrink-0 flex-col border-b border-[#2d3348] bg-[#141720]/35 p-4 md:w-[220px] md:border-b-0 md:border-r">
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Equip to Slot {activeSlot + 1}
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 md:max-h-[310px] md:flex-col md:overflow-x-visible md:overflow-y-auto md:pb-0">
              {STANCE_IDS.map((id) => {
                const def = COMBAT_STANCES[id];
                const rank = getMasteryRank(masteryXp[id] ?? 0);
                const equippedSlot =
                  draft.weapons[0] === id ? 0 : draft.weapons[1] === id ? 1 : null;
                const isActiveWeapon = equippedSlot === activeSlot;
                const isOtherSlotWeapon = equippedSlot !== null && equippedSlot !== activeSlot;

                return (
                  <button
                    key={id}
                    type="button"
                    data-armory-weapon={id}
                    aria-pressed={isActiveWeapon}
                    onClick={() => handleEquip(id)}
                    className={`flex shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition md:w-full ${
                      isActiveWeapon
                        ? 'border-[#f5c518]/75 bg-[#f5c518]/[0.10] font-semibold text-white'
                        : isOtherSlotWeapon
                          ? 'border-[#60a5fa]/40 bg-[#60a5fa]/[0.07] font-medium text-slate-200 hover:border-[#60a5fa]/65 hover:bg-[#60a5fa]/[0.12]'
                          : 'border-[#2d3348]/80 bg-[#1e2230]/70 font-medium text-slate-300 hover:border-[#3d4561] hover:bg-[#24293a] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-sm leading-none">{def.emoji}</span>
                      <span className="capitalize">{getWeaponArchetype(id)}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {equippedSlot !== null && (
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded text-[10px] font-extrabold ${
                            equippedSlot === 0
                              ? 'bg-[#f5c518] text-[#11131a]'
                              : 'border border-[#60a5fa]/50 bg-[#60a5fa]/20 text-[#60a5fa]'
                          }`}
                        >
                          {equippedSlot + 1}
                        </span>
                      )}
                      <span className="text-[11px] tabular-nums text-slate-400">R{rank}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Detail Panel */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#171a24] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl leading-none">{activeDef.emoji}</span>
                <h3 className="text-lg font-bold capitalize tracking-tight text-white">
                  {getWeaponArchetype(activeStance)}
                </h3>
                <span className="rounded-md bg-[#252a3b] px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-200">
                  Rank {activeProgress.rank}
                </span>
              </div>
              <span className="text-xs font-bold text-[#f5c518]">Slot {activeSlot + 1}</span>
            </div>

            {/* Slim 3px Mastery XP Bar */}
            <div
              className="mt-2.5 h-[3px] w-full overflow-hidden rounded-full bg-[#252a3b]"
              title={`${activeProgress.currentXp}/${activeProgress.nextRankXp} XP`}
            >
              <div
                className="h-full rounded-full bg-[#f5c518] transition-[width] duration-200"
                style={{ width: `${activeProgress.pct}%` }}
              />
            </div>

            <p className="mt-2.5 text-xs text-slate-400 sm:text-[13px]">{activeDef.tagline}</p>

            <div className="mt-4 mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Abilities
            </div>

            <div className="space-y-2.5">
              {activeOptions.map((ability) => {
                const unlocked = isAbilityUnlocked(ability, masteryXp);
                const isBound = activeAbilitySlots.includes(ability.id);
                return (
                  <div
                    key={ability.id}
                    data-ability-id={ability.id}
                    className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                      !unlocked
                        ? 'border-[#2d3348]/70 bg-[#1e2230]/50 opacity-60'
                        : isBound
                          ? 'border-[#f5c518]/60 bg-[#f5c518]/[0.06]'
                          : 'border-[#2d3348] bg-[#1e2230]'
                    }`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2d3348] bg-[#141720] text-lg leading-none">
                      {ability.emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{ability.name}</span>
                        <span className="rounded bg-[#252a3b] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-300">
                          {Math.round(ability.cooldownMs / 1000)}s
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-slate-400">
                        {describeAbility(ability)}
                      </p>
                    </div>
                    {unlocked ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {SLOT_KEYS.map((label, k) => {
                          const on = activeAbilitySlots[k] === ability.id;
                          const rLocked = k === 1 && activeUnlockedCount < 2;
                          return (
                            <button
                              key={label}
                              type="button"
                              disabled={rLocked}
                              aria-pressed={on}
                              aria-label={`${ability.name} ${label}`}
                              onClick={() => handleAssignKey(ability.id, k as 0 | 1)}
                              className={`flex h-9 w-10 items-center justify-center rounded-lg border text-xs font-extrabold transition ${
                                on
                                  ? 'cursor-pointer border-[#f5c518] bg-[#f5c518] text-[#11131a]'
                                  : rLocked
                                    ? 'cursor-not-allowed border-[#2d3348]/60 bg-[#141720]/60 text-slate-600'
                                    : 'cursor-pointer border-[#2d3348] bg-[#141720] text-slate-300 hover:border-[#3d4561] hover:bg-[#24293a] hover:text-white'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#2d3348] bg-[#141720] px-2.5 py-1.5 text-xs font-semibold text-slate-400">
                        <Lock className="h-3.5 w-3.5" />
                        Rank {ability.unlockRank}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#2d3348] bg-[#141720]/80 px-5 py-3.5">
          <div className="min-w-0">
            {error ? (
              <span className="rounded-full bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-200 ring-1 ring-rose-300/35">
                {error}
              </span>
            ) : dirty ? (
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300">
                <span className="h-2 w-2 rounded-full bg-[#f5c518]" />
                Unsaved changes
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {dirty && (
              <button
                type="button"
                onClick={handleReset}
                className="cursor-pointer rounded-xl border border-[#2d3348] bg-[#1e2230] px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-[#3d4561] hover:bg-[#282e42] hover:text-white"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              disabled={!dirty || Boolean(error) || saving}
              onClick={handleSave}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                dirty && !error && !saving
                  ? 'cursor-pointer bg-[#f5c518] text-[#11131a] shadow-lg shadow-[#f5c518]/20 hover:bg-[#fbd13b]'
                  : 'cursor-not-allowed bg-[#252a3b] text-slate-500'
              }`}
            >
              Save
              {dirty && !error && <span className="h-1.5 w-1.5 rounded-full bg-[#11131a]" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
