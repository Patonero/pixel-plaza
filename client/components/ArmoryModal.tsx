import { useEffect, useRef, useState } from 'react';
import {
  COMBAT_STANCES,
  STANCE_IDS,
  WEAPON_ABILITIES,
  createDefaultCombatBuild,
  getMasteryRank,
  getWeaponArchetype,
  getWeaponAbilityOptions,
  hasFreeAbility,
  isAbilityUnlocked,
  validateCombatBuild,
  type CombatBuild,
  type CombatProgressionState,
  type StanceId,
} from '@shared/combat';
import { Lock, Plus, X } from 'lucide-react';
import { AbilityTooltip } from './AbilityTooltip';

export interface ArmoryModalProps {
  combatProgress: CombatProgressionState | null;
  onSave: (build: CombatBuild) => void;
  onClose: () => void;
}

const SLOT_KEYS = ['Q', 'R'] as const;

function cloneBuild(build: CombatBuild): CombatBuild {
  return {
    weapons: [build.weapons[0], build.weapons[1]],
    abilities: Object.fromEntries(
      STANCE_IDS.map((s) => [s, [...(build.abilities[s] ?? [null, null])]])
    ) as CombatBuild['abilities'],
  };
}

export function ArmoryModal({ combatProgress, onSave, onClose }: ArmoryModalProps) {
  const [draft, setDraft] = useState<CombatBuild>(() =>
    cloneBuild(combatProgress?.loadout.build ?? createDefaultCombatBuild())
  );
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

  const pickWeapon = (slot: 0 | 1, stance: StanceId) =>
    setDraft((prev) => {
      const next = cloneBuild(prev);
      next.weapons[slot] = stance;
      return next;
    });

  const toggleKey = (stance: StanceId, abilityId: string, key: 0 | 1) =>
    setDraft((prev) => {
      const next = cloneBuild(prev);
      const slots = next.abilities[stance];
      if (slots[key] === abilityId) {
        slots[key] = null;
      } else {
        if (slots[1 - key] === abilityId) slots[1 - key] = null;
        slots[key] = abilityId;
      }
      return next;
    });

  const save = () => {
    if (error) return;
    progressAtSave.current = combatProgress;
    setSaving(true);
    onSave(draft);
  };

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
        aria-label="Armory"
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-amber-300/20 bg-slate-900/95 shadow-2xl shadow-black/65 backdrop-blur-xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 text-base ring-1 ring-amber-300/30">
              🗡️
            </span>
            <h2 className="text-sm font-extrabold tracking-tight text-white">Armory</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {([0, 1] as const).map((slot) => {
            const stance = draft.weapons[slot];
            const other = draft.weapons[1 - slot];
            const abilitySlots = draft.abilities[stance];
            return (
              <div
                key={slot}
                data-armory-slot={slot}
                className="rounded-2xl border border-white/10 bg-slate-950/60 p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="w-16 shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-slate-400">
                    Weapon {slot + 1}
                  </span>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {STANCE_IDS.map((id) => {
                      const def = COMBAT_STANCES[id];
                      const selected = id === stance;
                      const taken = id === other;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={taken}
                          aria-pressed={selected}
                          onClick={() => pickWeapon(slot, id)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                            selected
                              ? 'cursor-pointer text-slate-950'
                              : taken
                                ? 'cursor-not-allowed border-white/5 text-slate-600'
                                : 'cursor-pointer border-white/15 bg-white/5 text-slate-200 hover:border-white/30'
                          }`}
                          style={
                            selected
                              ? { backgroundColor: def.accentColor, borderColor: def.accentColor }
                              : undefined
                          }
                        >
                          <span>{def.emoji}</span>
                          <span className="capitalize">{getWeaponArchetype(id)}</span>
                          <span className="tabular-nums opacity-75">
                            R{getMasteryRank(masteryXp[id] ?? 0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  {SLOT_KEYS.map((label, k) => {
                    const id = abilitySlots[k];
                    const socketed = id ? WEAPON_ABILITIES[id] : undefined;
                    return (
                      <div
                        key={label}
                        aria-label={`${COMBAT_STANCES[stance].name} ${label}: ${socketed?.name ?? 'Empty'}`}
                        className={`flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-bold ${
                          socketed ? 'border-amber-300/50 bg-amber-400/10 text-white' : 'border-dashed border-white/20 text-slate-400'
                        }`}
                      >
                        <span className="text-[10px] font-black text-amber-300/80">{label}</span>
                        {socketed ? (
                          <>
                            <span>{socketed.emoji}</span>
                            <span className="truncate">{socketed.name}</span>
                          </>
                        ) : hasFreeAbility(stance, abilitySlots, masteryXp) ? (
                          <Plus className="h-3.5 w-3.5 text-amber-200" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3 w-3" aria-hidden="true" />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {getWeaponAbilityOptions(stance).map((ability, col) => {
                    const unlocked = isAbilityUnlocked(ability, masteryXp);
                    const keyIdx = abilitySlots.indexOf(ability.id);
                    return (
                      <AbilityTooltip
                        key={ability.id}
                        ability={ability}
                        id={`armory-tip-${ability.id}`}
                        align={col === 0 ? 'start' : col === 2 ? 'end' : 'center'}
                        footer={`${ability.cooldownMs / 1000}s cooldown${unlocked ? '' : ` · Rank ${ability.unlockRank}`}`}
                      >
                      <div
                        data-ability-id={ability.id}
                        className={`flex w-full flex-col items-center gap-1 rounded-xl border p-2 text-center ${
                          keyIdx >= 0
                            ? 'border-amber-300/50 bg-amber-400/10'
                            : 'border-white/10 bg-white/5'
                        } ${unlocked ? '' : 'opacity-55'}`}
                      >
                        <span className="text-lg leading-none">{ability.emoji}</span>
                        <span className="text-[11px] font-extrabold leading-tight text-white">
                          {ability.name}
                        </span>
                        <span className="text-[10px] tabular-nums text-slate-400">
                          {ability.cooldownMs / 1000}s
                        </span>
                        {unlocked ? (
                          <div className="flex gap-1">
                            {SLOT_KEYS.map((label, k) => {
                              const on = abilitySlots[k] === ability.id;
                              return (
                                <button
                                  key={label}
                                  type="button"
                                  aria-pressed={on}
                                  aria-label={`${ability.name} ${label}`}
                                  aria-describedby={`armory-tip-${ability.id}`}
                                  onClick={() => toggleKey(stance, ability.id, k as 0 | 1)}
                                  className={`h-6 w-6 cursor-pointer rounded-md border text-[11px] font-extrabold transition ${
                                    on
                                      ? 'border-amber-300 bg-amber-400 text-slate-950'
                                      : 'border-white/20 bg-slate-900 text-slate-300 hover:border-white/40'
                                  }`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-extrabold text-slate-300">
                            <Lock className="h-3 w-3" />
                            Rank {ability.unlockRank}
                          </span>
                        )}
                      </div>
                      </AbilityTooltip>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-end gap-2">
            {error && (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-200 ring-1 ring-rose-300/35">
                {error}
              </span>
            )}
            <button
              type="button"
              disabled={Boolean(error) || saving}
              onClick={save}
              className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
