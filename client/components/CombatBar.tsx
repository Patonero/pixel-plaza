import { useEffect, useRef, useState } from 'react';
import { serverNow } from '../serverClock';
import { AbilityTooltip } from './AbilityTooltip';
import {
  BOMB_CONFIG,
  COMBAT_GEAR,
  GEAR_SLOTS,
  SHIELD_CONFIG,
  WEAPON_ABILITIES,
  computeCombatStats,
  createDefaultCombatBuild,
  getMasteryRank,
  getShieldMaxHp,
  hasFreeAbility,
  type AbilitySlot,
  type CombatPlayerState,
  type CombatProgressionState,
  type GearSlot,
  type StanceId,
} from '@shared/combat';
import { COMBAT_TUNING, getHasteFactor, getRunBuffAggregate, getWeaponAbilityTimings } from '@shared/combatTuning';
import { ChevronUp, Lock, Plus, Shield } from 'lucide-react';
import { RUN_BUFFS, RUN_BUFF_IDS } from '@shared/dungeons';
import { useDismissible } from '../hooks/useUiHelpers';

export interface LocalCombatHudState {
  chargeProgress?: number;
  chargeReady?: boolean;
  shieldActive?: boolean;
  comboStep?: 0 | 1 | 2 | 3;
}

export interface CombatBarProps {
  combatPlayer: CombatPlayerState | null;
  combatProgress?: CombatProgressionState | null;
  localHud?: LocalCombatHudState | null;
  activeBombCount?: number;
  nearbyFaintedAlly: { connectionId: string; username: string } | null;
  onAttack: () => void;
  onShieldChange: (active: boolean) => void;
  onDodge: () => void;
  onSwitchStance: (stance: StanceId) => void;
  onCastAbility: (slot: AbilitySlot) => void;
  onEquipGear: (slot: GearSlot, gearId: string) => void;
  onSelectTitle?: (title: string | null) => void;
  onCheerRevive: (targetId: string) => void;
  reviveLabel: string;
}

const DEFAULT_COMBAT_BUILD = createDefaultCombatBuild();
const ABILITY_KEYS = ['Q', 'R'] as const; // E stays interact (New World convention)

const SLOT_LABELS: Record<GearSlot, string> = {
  weapon: 'Weapon',
  charm: 'Charm',
  cloak: 'Cloak',
};

interface WeaponSlotMeta {
  emoji: string;
  label: string;
  actionLabel: string;
  activeClasses: string;
  rankClasses: string;
  pipActive: string;
}

const WEAPON_SLOTS: Record<StanceId, WeaponSlotMeta> = {
  'lantern-blade': {
    emoji: '⚔️',
    label: 'Sword',
    actionLabel: 'Slash',
    activeClasses:
      'border-amber-400/65 bg-amber-500/20 text-white ring-1 ring-amber-400/45 shadow-[0_0_12px_rgba(245,158,11,0.25)]',
    rankClasses: 'text-amber-200/90',
    pipActive: 'bg-amber-300 shadow-[0_0_5px_rgba(251,191,36,0.85)]',
  },
  starbow: {
    emoji: '🏹',
    label: 'Blaster',
    actionLabel: 'Fire',
    activeClasses:
      'border-sky-400/65 bg-sky-500/20 text-white ring-1 ring-sky-400/45 shadow-[0_0_12px_rgba(56,189,248,0.25)]',
    rankClasses: 'text-sky-200/90',
    pipActive: 'bg-sky-300 shadow-[0_0_5px_rgba(56,189,248,0.85)]',
  },
  'hearth-mender': {
    emoji: '💣',
    label: 'Bomb',
    actionLabel: 'Bomb',
    activeClasses:
      'border-emerald-400/65 bg-emerald-500/20 text-white ring-1 ring-emerald-400/45 shadow-[0_0_12px_rgba(52,211,153,0.25)]',
    rankClasses: 'text-emerald-200/90',
    pipActive: 'bg-emerald-300 shadow-[0_0_5px_rgba(52,211,153,0.85)]',
  },
  'frost-staff': {
    emoji: '🪄',
    label: 'Staff',
    actionLabel: 'Bolt',
    activeClasses:
      'border-cyan-300/65 bg-cyan-400/20 text-white ring-1 ring-cyan-300/45 shadow-[0_0_12px_rgba(103,232,249,0.25)]',
    rankClasses: 'text-cyan-200/90',
    pipActive: 'bg-cyan-300 shadow-[0_0_5px_rgba(103,232,249,0.85)]',
  },
  'ember-axe': {
    emoji: '🪓',
    label: 'Axe',
    actionLabel: 'Cleave',
    activeClasses:
      'border-orange-400/65 bg-orange-500/20 text-white ring-1 ring-orange-400/45 shadow-[0_0_12px_rgba(249,115,22,0.25)]',
    rankClasses: 'text-orange-200/90',
    pipActive: 'bg-orange-300 shadow-[0_0_5px_rgba(249,115,22,0.85)]',
  },
  'raven-glaive': {
    emoji: '🌙',
    label: 'Glaive',
    actionLabel: 'Sweep',
    activeClasses:
      'border-slate-300/65 bg-slate-400/20 text-white ring-1 ring-slate-300/45 shadow-[0_0_12px_rgba(203,213,225,0.25)]',
    rankClasses: 'text-slate-200/90',
    pipActive: 'bg-slate-200 shadow-[0_0_5px_rgba(203,213,225,0.85)]',
  },
  cindermaw: {
    emoji: '🔨',
    label: 'Hammer',
    actionLabel: 'Cleave',
    activeClasses:
      'border-red-400/65 bg-red-500/20 text-white ring-1 ring-red-400/45 shadow-[0_0_12px_rgba(239,68,68,0.25)]',
    rankClasses: 'text-red-200/90',
    pipActive: 'bg-red-300 shadow-[0_0_5px_rgba(239,68,68,0.85)]',
  },
};

export function CombatBar({
  combatPlayer,
  combatProgress,
  localHud,
  activeBombCount = 0,
  nearbyFaintedAlly,
  onAttack,
  onShieldChange,
  onDodge,
  onSwitchStance,
  onCastAbility,
  onEquipGear,
  onSelectTitle,
  onCheerRevive,
  reviveLabel,
}: CombatBarProps) {
  const [gearOpen, setGearOpen] = useState(false);
  const [hudShieldHeld, setHudShieldHeld] = useState(false);
  const [now, setNow] = useState(() => serverNow());
  const gearRef = useRef<HTMLDivElement | null>(null);
  const hudShieldHeldRef = useRef(false);

  useDismissible(gearRef, gearOpen, () => setGearOpen(false));

  useEffect(() => {
    return () => {
      if (hudShieldHeldRef.current) {
        hudShieldHeldRef.current = false;
        onShieldChange(false);
      }
    };
  }, [onShieldChange]);

  const latestTimerEnd = combatPlayer
    ? Math.max(
        combatPlayer.dodgeReadyAt,
        combatPlayer.fainted ? combatPlayer.faintRecoverAt : 0,
        combatPlayer.shieldBrokenUntil,
        combatPlayer.reloadingUntil,
        combatPlayer.comboStep > 0 ? combatPlayer.comboExpiresAt : 0,
        combatPlayer.chargeReadyAt ?? 0,
        combatPlayer.abilityCooldownEndsAt[0],
        combatPlayer.abilityCooldownEndsAt[1]
      )
    : 0;

  useEffect(() => {
    if (latestTimerEnd <= serverNow()) return;
    setNow(serverNow());
    const timer = window.setInterval(() => {
      const current = serverNow();
      setNow(current);
      if (current >= latestTimerEnd) {
        window.clearInterval(timer);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [latestTimerEnd]);

  if (!combatPlayer) return null;

  const tickNow = Math.max(now, serverNow());
  const stats = computeCombatStats(combatPlayer.loadout);
  const activeWeaponMeta = WEAPON_SLOTS[combatPlayer.stance];
  const build = combatProgress?.loadout.build ?? DEFAULT_COMBAT_BUILD;
  // Mirrors the server: run buffs scale haste and ability cooldowns (#128)
  const runBuffs = getRunBuffAggregate(combatPlayer.runBuffs);
  const hasteFactor = getHasteFactor(stats.haste, combatPlayer.hasteUntil > tickNow) * runBuffs.hasteMult;

  const hp = Math.max(0, Math.ceil(combatPlayer.hp));
  const maxHp = Math.max(1, combatPlayer.maxHp);
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const hpBarColor =
    hpPct > 55 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-rose-400';

  const shieldMaxHp = Math.max(1, combatPlayer.shieldMaxHp || getShieldMaxHp(stats.spirit));
  const shieldHp = Math.max(0, Math.min(shieldMaxHp, Math.ceil(combatPlayer.shieldHp)));
  const shieldBrokenRemMs = Math.max(0, combatPlayer.shieldBrokenUntil - tickNow);
  const shieldBroken = shieldBrokenRemMs > 0;
  const shieldBrokenSecs = shieldBroken ? Math.max(1, Math.ceil(shieldBrokenRemMs / 1000)) : 0;
  const shieldBrokenSweepPct = shieldBroken
    ? Math.min(100, (shieldBrokenRemMs / SHIELD_CONFIG.brokenDurationMs) * 100)
    : 0;
  const shieldPct = shieldBroken ? 0 : Math.max(0, Math.min(100, (shieldHp / shieldMaxHp) * 100));
  const isShieldActive =
    !combatPlayer.fainted &&
    !shieldBroken &&
    Boolean(hudShieldHeld || localHud?.shieldActive || combatPlayer.shieldActive);

  const serverChargeProgress =
    combatPlayer.chargingSince !== null && combatPlayer.chargeReadyAt !== null
      ? Math.max(
          0,
          Math.min(
            1,
            (tickNow - combatPlayer.chargingSince) /
              Math.max(1, combatPlayer.chargeReadyAt - combatPlayer.chargingSince)
          )
        )
      : 0;
  const chargeProgress = Math.max(
    0,
    Math.min(
      1,
      localHud?.chargeProgress !== undefined ? localHud.chargeProgress : serverChargeProgress
    )
  );
  const chargeReady = Boolean(
    localHud?.chargeReady !== undefined ? localHud.chargeReady : chargeProgress >= 0.999
  );

  const faintSecs = combatPlayer.fainted
    ? Math.max(1, Math.ceil((combatPlayer.faintRecoverAt - tickNow) / 1000))
    : 0;

  const dodgeRemMs = Math.max(0, combatPlayer.dodgeReadyAt - tickNow);
  const dodgeOnCd = dodgeRemMs > 0;
  const dodgeSweepPct = dodgeOnCd
    ? Math.min(100, (dodgeRemMs / COMBAT_TUNING.dodge.cooldownMs) * 100)
    : 0;

  const activeComboStep =
    localHud?.comboStep !== undefined
      ? localHud.comboStep
      : combatPlayer.comboExpiresAt > tickNow
        ? combatPlayer.comboStep
        : 0;
  const isReloading = combatPlayer.reloadingUntil > tickNow;
  const maxAmmo = Math.max(1, combatPlayer.maxAmmo || 3);
  const currentAmmo = Math.max(0, Math.min(maxAmmo, combatPlayer.ammo));
  const clampedActiveBombs = Math.max(0, Math.min(BOMB_CONFIG.maxActive, activeBombCount));
  const readyBombs = Math.max(0, BOMB_CONFIG.maxActive - clampedActiveBombs);

  const equippedBySlot: Record<GearSlot, string> = {
    weapon: combatPlayer.loadout.weaponId,
    charm: combatPlayer.loadout.charmId,
    cloak: combatPlayer.loadout.cloakId,
  };
  const unlockedGearIds = combatProgress?.unlockedGearIds ?? [];
  const unlockedTitles = combatProgress?.titles ?? [];
  const activeTitle = combatProgress?.activeTitle ?? null;

  const handleShieldDown = () => {
    if (combatPlayer.fainted || shieldBroken) return;
    hudShieldHeldRef.current = true;
    setHudShieldHeld(true);
    onShieldChange(true);
  };

  const handleShieldUp = () => {
    if (!hudShieldHeldRef.current) return;
    hudShieldHeldRef.current = false;
    setHudShieldHeld(false);
    onShieldChange(false);
  };

  return (
    <div className="pointer-events-auto fixed bottom-20 left-1/2 z-20 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-2xl border border-emerald-400/25 bg-slate-900/92 px-3 py-2 shadow-2xl backdrop-blur-md">
      {/* Top Edge Charge Hairline (0px extra height) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden rounded-t-2xl">
        {chargeProgress > 0 && (
          <div
            className={`h-full transition-[width] duration-75 ${
              chargeReady
                ? 'animate-pulse bg-yellow-300 shadow-[0_0_12px_rgba(253,224,71,0.95)]'
                : 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 shadow-[0_0_8px_rgba(251,191,36,0.65)]'
            }`}
            style={{ width: `${Math.round(chargeProgress * 100)}%` }}
          />
        )}
      </div>

      {/* Row 1: HP Bar, Shield Energy Bar, Dizzy/Title, Combat Gear */}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {/* HP Bar */}
          <div className="relative h-4 w-24 overflow-hidden rounded-full border border-white/15 bg-slate-950/90">
            <div
              className={`h-full transition-[width] duration-150 ${hpBarColor}`}
              style={{ width: `${hpPct}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-extrabold tabular-nums text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
              {hp}/{maxHp}
            </span>
          </div>

          {/* Shield Energy Bar */}
          <div
            className={`relative h-4 w-20 overflow-hidden rounded-full border transition ${
              shieldBroken
                ? 'animate-pulse border-rose-400/75 bg-rose-950/85'
                : isShieldActive
                  ? 'border-cyan-300/85 bg-slate-950/90 ring-1 ring-cyan-300/70 shadow-[0_0_10px_rgba(34,211,238,0.65)]'
                  : 'border-cyan-300/25 bg-slate-950/90'
            }`}
          >
            {!shieldBroken && (
              <div
                className={`h-full transition-[width] duration-150 ${
                  shieldPct < 50 ? 'bg-amber-400' : 'bg-cyan-400'
                }`}
                style={{ width: `${shieldPct}%` }}
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center gap-0.5 text-[10px] font-extrabold tabular-nums text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
              {shieldBroken ? (
                <span className="text-rose-200">💥 {shieldBrokenSecs}s</span>
              ) : (
                <>
                  <Shield className="h-2.5 w-2.5 shrink-0 text-cyan-100" />
                  <span>
                    {shieldHp}/{shieldMaxHp}
                  </span>
                </>
              )}
            </span>
          </div>

          {combatPlayer.fainted && (
            <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-amber-300/45 bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-amber-200">
              Dizzy · {faintSecs}s
            </span>
          )}

          {activeTitle && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-violet-300/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-extrabold text-violet-200">
              ★ {activeTitle}
            </span>
          )}

          {RUN_BUFF_IDS.map((id) => {
            const stacks = combatPlayer.runBuffs?.[id] ?? 0;
            if (stacks <= 0) return null;
            return (
              <span
                key={id}
                title={RUN_BUFFS[id].label}
                className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-200"
              >
                {RUN_BUFFS[id].label.split(' ')[0]}
                {stacks > 1 && <span className="tabular-nums opacity-80">×{stacks}</span>}
              </span>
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

      {/* Row 2: 2 Build Weapon Slots + Q/R Abilities + Attack / Shield / Dash / Cheer */}
      <div className="flex items-center gap-1.5">
        {build.weapons.map((id, idx) => {
          const meta = WEAPON_SLOTS[id];
          const active = combatPlayer.stance === id;
          const masteryRank = getMasteryRank(combatProgress?.masteryXp[id] ?? 0);

          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => onSwitchStance(id)}
              className={`relative flex h-11 min-w-[72px] cursor-pointer flex-col items-center justify-center rounded-xl border px-2 transition ${
                active
                  ? meta.activeClasses
                  : 'border-white/10 bg-slate-950/75 text-slate-400 hover:border-white/25 hover:bg-slate-800/80 hover:text-slate-100'
              }`}
            >
              <span className="pointer-events-none absolute left-1.5 top-0.5 text-[8px] font-black leading-none text-slate-400">
                {idx + 1}
              </span>
              <span
                className={`pointer-events-none absolute right-1.5 top-0.5 text-[8px] font-extrabold leading-none tabular-nums ${
                  active ? meta.rankClasses : 'text-slate-500'
                }`}
              >
                Lv.{masteryRank}
              </span>

              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold leading-none">
                <span className="text-xs leading-none">{meta.emoji}</span>
                <span>{meta.label}</span>
              </span>

              {/* Built-in Combo / Clip / Bomb Pip Strip on Active Weapon */}
              {active && (
                <span className="pointer-events-none absolute inset-x-2 bottom-1 flex items-center justify-center gap-1">
                  {id === 'lantern-blade' &&
                    [1, 2, 3].map((pip) => {
                      const lit = activeComboStep >= pip;
                      const isFinisher = pip === 3 && activeComboStep === 3;
                      return (
                        <span
                          key={pip}
                          className={`h-1 flex-1 rounded-full transition-all ${
                            isFinisher
                              ? 'bg-yellow-300 shadow-[0_0_6px_rgba(253,224,71,0.95)]'
                              : lit
                                ? meta.pipActive
                                : 'bg-white/15'
                          }`}
                        />
                      );
                    })}

                  {id === 'starbow' &&
                    Array.from({ length: maxAmmo }, (_, idx) => {
                      const filled = !isReloading && idx < currentAmmo;
                      return (
                        <span
                          key={idx}
                          className={`h-1 flex-1 rounded-full transition-all ${
                            isReloading
                              ? 'animate-pulse bg-amber-300/60'
                              : filled
                                ? meta.pipActive
                                : 'bg-white/15'
                          }`}
                        />
                      );
                    })}

                  {id === 'ember-axe' && (
                    <>
                      {[1, 2].map((pip) => (
                        <span
                          key={pip}
                          className={`h-1 flex-1 rounded-full transition-all ${
                            activeComboStep >= pip ? meta.pipActive : 'bg-white/15'
                          }`}
                        />
                      ))}
                      {Array.from({ length: combatPlayer.bloodthirstHits }, (_, idx) => (
                        <span
                          key={`bt${idx}`}
                          className="h-1 w-1 shrink-0 rounded-full bg-rose-400 shadow-[0_0_4px_rgba(251,113,133,0.9)]"
                        />
                      ))}
                    </>
                  )}

                  {id === 'raven-glaive' && (
                    <>
                      {[1, 2, 3].map((pip) => (
                        <span
                          key={pip}
                          className={`h-1 flex-1 rounded-full transition-all ${
                            activeComboStep >= pip ? meta.pipActive : 'bg-white/15'
                          }`}
                        />
                      ))}
                      {Array.from({ length: combatPlayer.fortuneHits }, (_, idx) => (
                        <span
                          key={`fr${idx}`}
                          className="h-1 w-1 shrink-0 rounded-full bg-amber-200 shadow-[0_0_4px_rgba(253,230,138,0.9)]"
                        />
                      ))}
                    </>
                  )}

                  {id === 'cindermaw' && (
                    <>
                      {[1, 2].map((pip) => (
                        <span
                          key={pip}
                          className={`h-1 flex-1 rounded-full transition-all ${
                            activeComboStep >= pip ? meta.pipActive : 'bg-white/15'
                          }`}
                        />
                      ))}
                      {Array.from({ length: COMBAT_TUNING.hammer.heatMax }, (_, idx) => (
                        <span
                          key={`ht${idx}`}
                          className={`h-1 w-1 shrink-0 rounded-full ${
                            idx < combatPlayer.heat
                              ? `bg-orange-400 shadow-[0_0_4px_rgba(251,146,60,0.9)]${
                                  combatPlayer.heat >= COMBAT_TUNING.hammer.heatMax ? ' animate-pulse' : ''
                                }`
                              : 'bg-white/15'
                          }`}
                        />
                      ))}
                    </>
                  )}

                  {id === 'hearth-mender' &&
                    Array.from({ length: BOMB_CONFIG.maxActive }, (_, idx) => {
                      const isReady = idx < readyBombs;
                      return (
                        <span
                          key={idx}
                          className={`h-1 flex-1 rounded-full transition-all ${
                            isReady
                              ? meta.pipActive
                              : 'animate-pulse bg-amber-400/80 shadow-[0_0_5px_rgba(251,191,36,0.7)]'
                          }`}
                        />
                      );
                    })}
                </span>
              )}
            </button>
          );
        })}

        {/* Q / E Abilities of the Active Weapon */}
        {ABILITY_KEYS.map((keycap, idx) => {
          const slot = idx as AbilitySlot;
          const abilityId = build.abilities[combatPlayer.stance]?.[slot] ?? null;
          const ability = abilityId ? WEAPON_ABILITIES[abilityId] : undefined;
          const cdRemMs = Math.max(0, combatPlayer.abilityCooldownEndsAt[slot] - tickNow);
          const onCd = Boolean(ability) && cdRemMs > 0;
          const cdTotalMs = ability
            ? Math.max(
                COMBAT_TUNING.abilities.lockFloorMs,
                Math.round(getWeaponAbilityTimings(ability, hasteFactor).cooldownMs * runBuffs.abilityCooldownMult)
              )
            : 1;
          const cdSweepPct = onCd ? Math.min(100, (cdRemMs / Math.max(1, cdTotalMs)) * 100) : 0;
          const disabled = !ability || onCd || combatPlayer.fainted;
          const free =
            !ability &&
            hasFreeAbility(combatPlayer.stance, build.abilities[combatPlayer.stance] ?? [], combatProgress?.masteryXp ?? {});
          return (
            <AbilityTooltip
              key={keycap}
              ability={ability}
              id={`ability-tip-${keycap}`}
              footer={ability ? `${keycap} · ${Math.round(cdTotalMs / 100) / 10}s cooldown` : undefined}
            >
            <button
              type="button"
              disabled={disabled}
              onClick={() => onCastAbility(slot)}
              aria-label={ability?.name ?? `${keycap} ${free ? 'Free' : 'Locked'}`}
              aria-describedby={ability ? `ability-tip-${keycap}` : undefined}
              className={`relative flex h-11 w-11 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border transition ${
                !ability
                  ? `cursor-not-allowed border-dashed bg-slate-950/50 ${free ? 'border-violet-300/45 text-violet-200' : 'border-white/20 text-slate-600'}`
                  : disabled
                    ? 'cursor-not-allowed border-white/10 bg-slate-950/80 text-slate-400'
                    : 'cursor-pointer border-violet-400/40 bg-violet-950/60 text-violet-50 hover:-translate-y-0.5 hover:border-violet-300/75 hover:bg-violet-900/70 active:translate-y-0'
              }`}
            >
              <span className="pointer-events-none absolute left-1 top-0.5 text-[8px] font-black leading-none text-violet-300/75">
                {keycap}
              </span>
              {ability ? (
                <>
                  <span className="text-base leading-none">{ability.emoji}</span>
                  <span className="mt-0.5 max-w-full truncate px-0.5 text-[8px] font-bold leading-none">
                    {ability.name.split(' ')[0]}
                  </span>
                </>
              ) : free ? (
                <Plus className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {onCd && (
                <>
                  <span
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/75 transition-[height] duration-75"
                    style={{ height: `${cdSweepPct}%` }}
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/45 text-xs font-black tabular-nums text-violet-100">
                    {Math.ceil(cdRemMs / 1000)}
                  </span>
                </>
              )}
            </button>
            </AbilityTooltip>
          );
        })}

        <div className="mx-0.5 h-7 w-px bg-white/10" aria-hidden="true" />

        {/* Attack (LMB) */}
        <button
          type="button"
          disabled={combatPlayer.fainted}
          onClick={onAttack}
          aria-label="Attack"
          className={`relative flex h-11 min-w-[74px] flex-col items-center justify-end overflow-hidden rounded-xl border px-2 pb-1.5 pt-3 transition ${
            combatPlayer.fainted
              ? 'cursor-not-allowed border-white/10 bg-slate-950/80 text-slate-500'
              : chargeReady
                ? 'cursor-pointer border-yellow-300/80 bg-amber-500/25 text-yellow-100 ring-1 ring-yellow-300/70 shadow-[0_0_12px_rgba(253,224,71,0.5)]'
                : chargeProgress > 0
                  ? 'cursor-pointer border-amber-400/65 bg-amber-500/20 text-amber-100'
                  : 'cursor-pointer border-white/15 bg-slate-800/90 text-white hover:-translate-y-0.5 hover:border-amber-300/60 hover:bg-slate-800 active:translate-y-0'
          }`}
        >
          <span className="pointer-events-none absolute left-1.5 top-1 text-[8px] font-black uppercase leading-none text-amber-300/75">
            LMB
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold leading-none">
            <span className="text-xs leading-none">{activeWeaponMeta.emoji}</span>
            <span>{activeWeaponMeta.actionLabel}</span>
          </span>
        </button>

        {/* Shield (RMB) */}
        <button
          type="button"
          disabled={combatPlayer.fainted || shieldBroken}
          aria-label="Raise Shield"
          aria-pressed={isShieldActive}
          onPointerDown={handleShieldDown}
          onPointerUp={handleShieldUp}
          onPointerLeave={handleShieldUp}
          onPointerCancel={handleShieldUp}
          className={`relative flex h-11 min-w-[74px] flex-col items-center justify-end overflow-hidden rounded-xl border px-2 pb-1.5 pt-3 transition ${
            combatPlayer.fainted || shieldBroken
              ? 'cursor-not-allowed border-rose-400/35 bg-rose-950/60 text-rose-200/75'
              : isShieldActive
                ? 'cursor-pointer border-cyan-300/85 bg-cyan-500/25 text-cyan-50 ring-1 ring-cyan-300/75 shadow-[0_0_14px_rgba(34,211,238,0.6)]'
                : 'cursor-pointer border-cyan-400/30 bg-cyan-950/65 text-cyan-100 hover:-translate-y-0.5 hover:border-cyan-300/70 hover:bg-cyan-900/75 active:translate-y-0'
          }`}
        >
          <span className="pointer-events-none absolute left-1.5 top-1 text-[8px] font-black uppercase leading-none text-cyan-300/75">
            RMB
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold leading-none">
            <span className="text-xs leading-none">🛡️</span>
            <span>Shield</span>
          </span>

          {shieldBroken && (
            <>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-rose-950/75 transition-[height] duration-75"
                style={{ height: `${shieldBrokenSweepPct}%` }}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/45 text-xs font-black tabular-nums text-rose-200">
                {(shieldBrokenRemMs / 1000).toFixed(1)}s
              </span>
            </>
          )}
        </button>

        {/* Dash (Space) */}
        <button
          type="button"
          disabled={combatPlayer.fainted || dodgeOnCd}
          onClick={onDodge}
          aria-label="Dodge Roll"
          className={`relative flex h-11 min-w-[72px] flex-col items-center justify-end overflow-hidden rounded-xl border px-2 pb-1.5 pt-3 transition ${
            combatPlayer.fainted || dodgeOnCd
              ? 'cursor-not-allowed border-white/10 bg-slate-950/80 text-slate-400'
              : 'cursor-pointer border-sky-400/35 bg-sky-950/75 text-sky-100 hover:-translate-y-0.5 hover:border-sky-300/70 hover:bg-sky-900/80 active:translate-y-0'
          }`}
        >
          <span className="pointer-events-none absolute left-1.5 top-1 text-[8px] font-black uppercase leading-none text-sky-300/75">
            Space
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold leading-none">
            <span className="text-xs leading-none">💨</span>
            <span>Dash</span>
          </span>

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
              {reviveLabel} {nearbyFaintedAlly.username}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
