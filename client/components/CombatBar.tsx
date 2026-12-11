import { useEffect, useRef, useState } from 'react';
import {
  COMBAT_ABILITIES,
  COMBAT_GEAR,
  COMBAT_STANCES,
  DODGE_COOLDOWN_MS,
  GEAR_SLOTS,
  STANCE_IDS,
  computeCombatStats,
  getMasteryRank,
  type CombatPlayerState,
  type CombatProgressionState,
  type GearSlot,
  type StanceId,
} from '@shared/combat';
import { ChevronUp, Shield } from 'lucide-react';
import { useDismissible } from '../hooks/useUiHelpers';

export interface CombatBarProps {
  combatPlayer: CombatPlayerState | null;
  combatProgress?: CombatProgressionState | null;
  nearbyFaintedAlly: { connectionId: string; username: string } | null;
  onCastSlot: (slot: 0 | 1 | 2 | 3) => void;
  onDodge: () => void;
  onSwitchStance: (stance: StanceId) => void;
  onEquipGear: (slot: GearSlot, gearId: string) => void;
  onSelectTitle?: (title: string | null) => void;
  onCheerRevive: (targetId: string) => void;
}

const SLOT_LABELS: Record<GearSlot, string> = {
  weapon: 'Weapon',
  charm: 'Charm',
  cloak: 'Cloak',
};

const ABILITY_SLOTS = [0, 1, 2, 3] as const;

export function CombatBar({
  combatPlayer,
  combatProgress,
  nearbyFaintedAlly,
  onCastSlot,
  onDodge,
  onSwitchStance,
  onEquipGear,
  onSelectTitle,
  onCheerRevive,
}: CombatBarProps) {
  const [gearOpen, setGearOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const gearRef = useRef<HTMLDivElement | null>(null);

  useDismissible(gearRef, gearOpen, () => setGearOpen(false));

  const latestTimerEnd = combatPlayer
    ? Math.max(
        combatPlayer.dodgeReadyAt,
        combatPlayer.fainted ? combatPlayer.faintRecoverAt : 0,
        combatPlayer.cooldownEndsAt[0],
        combatPlayer.cooldownEndsAt[1],
        combatPlayer.cooldownEndsAt[2],
        combatPlayer.cooldownEndsAt[3]
      )
    : 0;

  useEffect(() => {
    if (latestTimerEnd <= Date.now()) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= latestTimerEnd) {
        window.clearInterval(timer);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [latestTimerEnd]);

  if (!combatPlayer) return null;

  const tickNow = Math.max(now, Date.now());
  const stanceDef = COMBAT_STANCES[combatPlayer.stance];
  const stats = computeCombatStats(combatPlayer.loadout);

  const hp = Math.max(0, Math.ceil(combatPlayer.hp));
  const maxHp = Math.max(1, combatPlayer.maxHp);
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const hpBarColor =
    hpPct > 55 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-rose-400';

  const shield = Math.max(0, Math.ceil(combatPlayer.shield));
  const faintSecs = combatPlayer.fainted
    ? Math.max(1, Math.ceil((combatPlayer.faintRecoverAt - tickNow) / 1000))
    : 0;

  const dodgeRemMs = Math.max(0, combatPlayer.dodgeReadyAt - tickNow);
  const dodgeOnCd = dodgeRemMs > 0;
  const dodgeSweepPct = dodgeOnCd
    ? Math.min(100, (dodgeRemMs / DODGE_COOLDOWN_MS) * 100)
    : 0;

  const equippedBySlot: Record<GearSlot, string> = {
    weapon: combatPlayer.loadout.weaponId,
    charm: combatPlayer.loadout.charmId,
    cloak: combatPlayer.loadout.cloakId,
  };
  const unlockedGearIds = combatProgress?.unlockedGearIds ?? [];
  const unlockedTitles = combatProgress?.titles ?? [];
  const activeTitle = combatProgress?.activeTitle ?? null;

  return (
    <div className="pointer-events-auto fixed bottom-20 left-1/2 z-20 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-2xl border border-emerald-400/25 bg-slate-900/92 px-3 py-2 shadow-2xl backdrop-blur-md">
      {/* Top micro-strip: HP / Shield or Dizzy, Stance Switcher, Gear Chip */}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        {/* HP + Shield / Dizzy */}
        <div className="flex items-center gap-1.5">
          <div className="relative h-4 w-24 overflow-hidden rounded-full border border-white/15 bg-slate-950/90">
            <div
              className={`h-full transition-[width] duration-150 ${hpBarColor}`}
              style={{ width: `${hpPct}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-extrabold tabular-nums text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
              {hp}/{maxHp}
            </span>
          </div>

          {combatPlayer.fainted ? (
            <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-amber-300/45 bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-amber-200">
              Dizzy · {faintSecs}s
            </span>
          ) : shield > 0 ? (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-cyan-300/45 bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums text-cyan-200">
              <Shield className="h-2.5 w-2.5" />+{shield}
            </span>
          ) : null}

          {activeTitle && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-violet-300/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-extrabold text-violet-200">
              ★ {activeTitle}
            </span>
          )}
        </div>

        {/* 1-click Stance Switcher */}
        <div className="inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-slate-950/80 p-0.5">
          {STANCE_IDS.map((id) => {
            const def = COMBAT_STANCES[id];
            const active = combatPlayer.stance === id;
            const masteryRank = combatProgress
              ? getMasteryRank(combatProgress.masteryXp[id] ?? 0)
              : null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSwitchStance(id)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                  active
                    ? 'bg-emerald-500/25 text-white ring-1 ring-emerald-400/50'
                    : 'text-slate-400 hover:bg-white/10 hover:text-slate-100'
                }`}
              >
                <span>{def.emoji}</span>
                <span>{def.shortName}</span>
                {active && masteryRank !== null && (
                  <span className="rounded bg-emerald-400/25 px-1 text-[9px] font-extrabold tabular-nums text-emerald-200">
                    Lv.{masteryRank}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Gear Toggle Chip + Popover */}
        <div ref={gearRef} className="relative">
          <button
            type="button"
            onClick={() => setGearOpen((prev) => !prev)}
            aria-expanded={gearOpen}
            aria-label="Combat Gear"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums transition ${
              gearOpen
                ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100'
                : 'border-white/15 bg-slate-950/75 text-slate-300 hover:border-white/30 hover:text-white'
            }`}
          >
            <span>
              PWR {stats.power} · HST {stats.haste} · SPR {stats.spirit}
            </span>
            <ChevronUp
              className={`h-3 w-3 text-slate-400 transition ${gearOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {gearOpen && (
            <div className="absolute bottom-full right-0 z-30 mb-2 w-72 rounded-2xl border border-emerald-400/25 bg-slate-900/95 p-2.5 shadow-2xl shadow-black/60 backdrop-blur-xl">
              <div className="space-y-2">
                {GEAR_SLOTS.map((slot) => {
                  const items = COMBAT_GEAR.filter((g) => g.slot === slot);
                  const equippedId = equippedBySlot[slot];
                  return (
                    <div key={slot}>
                      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        {SLOT_LABELS[slot]}
                      </p>
                      <div className="space-y-1">
                        {items.map((item) => {
                          const isEquipped = item.id === equippedId;
                          const isPrestige = Boolean(item.bindOnPickup);
                          const isLocked =
                            isPrestige && !unlockedGearIds.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              disabled={isLocked}
                              onClick={() => {
                                if (!isLocked) onEquipGear(slot, item.id);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1 text-left text-[11px] font-semibold transition ${
                                isLocked
                                  ? 'cursor-not-allowed bg-white/[0.03] text-slate-500'
                                  : isEquipped
                                    ? isPrestige
                                      ? 'cursor-pointer bg-amber-500/20 text-amber-100 ring-1 ring-amber-300/65'
                                      : 'cursor-pointer bg-emerald-500/20 text-white ring-1 ring-emerald-400/50'
                                    : isPrestige
                                      ? 'cursor-pointer border border-amber-300/30 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20'
                                      : 'cursor-pointer bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              <span className="inline-flex min-w-0 items-center gap-1.5">
                                <span className={isLocked ? 'opacity-50' : ''}>
                                  {item.emoji}
                                </span>
                                <span className="truncate">{item.name}</span>
                              </span>
                              {isLocked ? (
                                <span className="shrink-0 rounded-full border border-white/10 bg-slate-950/70 px-1.5 py-0.5 text-[9px] font-bold text-slate-400">
                                  🔒 {item.unlockRequirement ?? 'Locked'}
                                </span>
                              ) : (
                                <span
                                  className={`shrink-0 text-[10px] font-bold tabular-nums ${
                                    isPrestige ? 'text-amber-200/90' : 'text-slate-400'
                                  }`}
                                >
                                  {item.power}/{item.haste}/{item.spirit}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {unlockedTitles.length > 0 && (
                  <div className="border-t border-white/10 pt-2">
                    <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Title
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectTitle?.(null)}
                        className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                          activeTitle === null
                            ? 'bg-emerald-500/25 text-white ring-1 ring-emerald-400/50'
                            : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        None
                      </button>
                      {unlockedTitles.map((title) => {
                        const selected = activeTitle === title;
                        return (
                          <button
                            key={title}
                            type="button"
                            onClick={() => onSelectTitle?.(title)}
                            className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                              selected
                                ? 'bg-violet-500/30 text-violet-100 ring-1 ring-violet-300/60'
                                : 'bg-white/5 text-slate-300 hover:bg-violet-500/20 hover:text-violet-100'
                            }`}
                          >
                            ★ {title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Ability Row: 4 Stance Slots + Space Dodge + Cheer Revive */}
      <div className="flex items-center gap-1.5">
        {ABILITY_SLOTS.map((slot) => {
          const abilityId = stanceDef.abilityIds[slot];
          const ability = COMBAT_ABILITIES[abilityId];
          if (!ability) return null;

          const remMs = Math.max(0, combatPlayer.cooldownEndsAt[slot] - tickNow);
          const onCooldown = remMs > 0;
          const sweepPct = onCooldown
            ? Math.min(100, (remMs / Math.max(1, ability.cooldownMs)) * 100)
            : 0;
          const disabled = combatPlayer.fainted || onCooldown;

          return (
            <button
              key={ability.id}
              type="button"
              disabled={disabled}
              onClick={() => onCastSlot(slot)}
              aria-label={`Cast ${ability.name}`}
              className={`relative flex h-11 min-w-[78px] flex-col items-center justify-center overflow-hidden rounded-xl border px-2 py-1 transition ${
                disabled
                  ? 'cursor-not-allowed border-white/10 bg-slate-950/80 text-slate-400'
                  : 'cursor-pointer border-white/15 bg-slate-800/90 text-white hover:-translate-y-0.5 hover:border-emerald-300/60 hover:bg-slate-800 active:translate-y-0'
              }`}
            >
              <span className="absolute left-1 top-0.5 text-[9px] font-black text-slate-400">
                {slot + 1}
              </span>
              <span className="text-sm leading-none">{ability.emoji}</span>
              <span className="mt-0.5 max-w-[74px] truncate text-[10px] font-bold leading-tight">
                {ability.name}
              </span>

              {onCooldown && (
                <>
                  <span
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/75 transition-[height] duration-75"
                    style={{ height: `${sweepPct}%` }}
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/45 text-xs font-black tabular-nums text-amber-200">
                    {(remMs / 1000).toFixed(1)}s
                  </span>
                </>
              )}
            </button>
          );
        })}

        {/* Space Dodge Roll */}
        <button
          type="button"
          disabled={combatPlayer.fainted || dodgeOnCd}
          onClick={onDodge}
          aria-label="Dodge Roll"
          className={`relative flex h-11 min-w-[66px] flex-col items-center justify-center overflow-hidden rounded-xl border px-2 py-1 transition ${
            combatPlayer.fainted || dodgeOnCd
              ? 'cursor-not-allowed border-white/10 bg-slate-950/80 text-slate-400'
              : 'cursor-pointer border-sky-400/35 bg-sky-950/75 text-sky-100 hover:-translate-y-0.5 hover:border-sky-300/70 hover:bg-sky-900/80 active:translate-y-0'
          }`}
        >
          <span className="absolute left-1 top-0.5 text-[8px] font-black uppercase text-sky-300/75">
            Space
          </span>
          <span className="text-sm leading-none">💨</span>
          <span className="mt-0.5 text-[10px] font-bold leading-tight">Dodge</span>

          {dodgeOnCd && (
            <>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/75 transition-[height] duration-75"
                style={{ height: `${dodgeSweepPct}%` }}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/45 text-xs font-black tabular-nums text-sky-200">
                {(dodgeRemMs / 1000).toFixed(1)}s
              </span>
            </>
          )}
        </button>

        {/* Nearby Fainted Ally Cheer Revive */}
        {nearbyFaintedAlly && (
          <button
            type="button"
            onClick={() => onCheerRevive(nearbyFaintedAlly.connectionId)}
            className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-xl border border-amber-300/65 bg-amber-500/25 px-2.5 text-xs font-extrabold text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.35)] transition hover:-translate-y-0.5 hover:bg-amber-400/35 active:translate-y-0"
          >
            <span>✨</span>
            <span className="max-w-[110px] truncate">
              Cheer {nearbyFaintedAlly.username}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
