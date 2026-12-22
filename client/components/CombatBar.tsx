import { useEffect, useRef, useState } from 'react';
import { serverNow } from '../serverClock';
import { AbilityTooltip } from './AbilityTooltip';
import {
  BOMB_CONFIG,
  SHIELD_CONFIG,
  WEAPON_ABILITIES,
  computeCombatStats,
  createDefaultCombatBuild,
  getShieldMaxHp,
  hasFreeAbility,
  type AbilitySlot,
  type CombatPlayerState,
  type CombatProgressionState,
  type StanceId,
} from '@shared/combat';
import { COMBAT_TUNING, getHasteFactor, getRunBuffAggregate, getWeaponAbilityTimings } from '@shared/combatTuning';
import { Lock, Plus, Shield } from 'lucide-react';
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
  onShieldChange: (active: boolean) => void;
  onDodge: () => void;
  onSwitchStance: (stance: StanceId) => void;
  onCastAbility: (slot: AbilitySlot) => void;
  onCheerRevive: (targetId: string) => void;
  reviveLabel: string;
}

const DEFAULT_COMBAT_BUILD = createDefaultCombatBuild();
const ABILITY_KEYS = ['Q', 'R'] as const; // E stays interact (New World convention)

const COMBAT_CONTROLS = [
  { label: 'Attack / Hold Heavy', keycap: 'LMB' },
  { label: 'Shield / Parry', keycap: 'RMB' },
  { label: 'Dash / Dodge', keycap: 'SPACE' },
  { label: 'Weapon Abilities', keycap: 'Q / R' },
  { label: 'Swap Weapons', keycap: '1 / 2' },
  { label: 'Chat', keycap: 'ENTER' },
] as const;

interface WeaponSlotMeta {
  emoji: string;
  label: string;
  pipActive: string;
}

const WEAPON_SLOTS: Record<StanceId, WeaponSlotMeta> = {
  'lantern-blade': {
    emoji: '⚔️',
    label: 'Sword',
    pipActive: 'bg-amber-300 shadow-[0_0_6px_rgba(251,191,36,0.85)]',
  },
  starbow: {
    emoji: '🏹',
    label: 'Blaster',
    pipActive: 'bg-sky-300 shadow-[0_0_6px_rgba(56,189,248,0.85)]',
  },
  'hearth-mender': {
    emoji: '💣',
    label: 'Bomb',
    pipActive: 'bg-emerald-300 shadow-[0_0_6px_rgba(52,211,153,0.85)]',
  },
  'frost-staff': {
    emoji: '🪄',
    label: 'Staff',
    pipActive: 'bg-cyan-300 shadow-[0_0_6px_rgba(103,232,249,0.85)]',
  },
  'ember-axe': {
    emoji: '🪓',
    label: 'Axe',
    pipActive: 'bg-orange-300 shadow-[0_0_6px_rgba(249,115,22,0.85)]',
  },
  'raven-glaive': {
    emoji: '🌙',
    label: 'Glaive',
    pipActive: 'bg-slate-200 shadow-[0_0_6px_rgba(203,213,225,0.85)]',
  },
  cindermaw: {
    emoji: '🔨',
    label: 'Hammer',
    pipActive: 'bg-orange-400 shadow-[0_0_6px_rgba(251,146,60,0.9)]',
  },
};

interface TimedEffectChip {
  key: string;
  emoji: string;
  label: string;
  remMs?: number;
  stacks?: number;
  tone: 'emerald' | 'amber' | 'rose';
}

export function CombatBar({
  combatPlayer,
  combatProgress,
  localHud,
  activeBombCount = 0,
  nearbyFaintedAlly,
  onShieldChange,
  onDodge,
  onSwitchStance,
  onCastAbility,
  onCheerRevive,
  reviveLabel,
}: CombatBarProps) {
  const [controlsOpen, setControlsOpen] = useState(false);
  const [hudShieldHeld, setHudShieldHeld] = useState(false);
  const [now, setNow] = useState(() => serverNow());
  const [readyFlashUntil, setReadyFlashUntil] = useState<[number, number]>([0, 0]);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const hudShieldHeldRef = useRef(false);
  const effectMaxMsRef = useRef<Map<string, number>>(new Map());
  const prevSlotCdRef = useRef<[boolean, boolean]>([false, false]);
  const prevAbilityIdsRef = useRef<[string | null, string | null]>([null, null]);

  useDismissible(controlsRef, controlsOpen, () => setControlsOpen(false));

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
        combatPlayer.abilityCooldownEndsAt[1],
        combatPlayer.hasteUntil,
        combatPlayer.warCryUntil,
        combatPlayer.steadfastUntil,
        combatPlayer.snareUntil,
        combatPlayer.rootUntil ?? 0,
        readyFlashUntil[0],
        readyFlashUntil[1]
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

  const build = combatProgress?.loadout.build ?? DEFAULT_COMBAT_BUILD;
  const tickNow = Math.max(now, serverNow());
  const qAbilityId = combatPlayer ? (build.abilities[combatPlayer.stance]?.[0] ?? null) : null;
  const rAbilityId = combatPlayer ? (build.abilities[combatPlayer.stance]?.[1] ?? null) : null;
  const qOnCd = Boolean(combatPlayer && qAbilityId && combatPlayer.abilityCooldownEndsAt[0] > tickNow);
  const rOnCd = Boolean(combatPlayer && rAbilityId && combatPlayer.abilityCooldownEndsAt[1] > tickNow);

  useEffect(() => {
    const prevCd = prevSlotCdRef.current;
    const prevIds = prevAbilityIdsRef.current;
    const curIds: [string | null, string | null] = [qAbilityId, rAbilityId];
    const curCd: [boolean, boolean] = [qOnCd, rOnCd];
    let flash0 = 0;
    let flash1 = 0;
    if (prevCd[0] && !curCd[0] && prevIds[0] && prevIds[0] === curIds[0]) flash0 = serverNow() + 450;
    if (prevCd[1] && !curCd[1] && prevIds[1] && prevIds[1] === curIds[1]) flash1 = serverNow() + 450;
    prevSlotCdRef.current = curCd;
    prevAbilityIdsRef.current = curIds;
    if (flash0 > 0 || flash1 > 0) {
      setReadyFlashUntil((prev) => [flash0 || prev[0], flash1 || prev[1]]);
    }
  }, [qAbilityId, rAbilityId, qOnCd, rOnCd]);

  if (!combatPlayer) return null;

  const stats = computeCombatStats(combatPlayer.loadout);
  const runBuffs = getRunBuffAggregate(combatPlayer.runBuffs);
  const hasteFactor = getHasteFactor(stats.haste, combatPlayer.hasteUntil > tickNow) * runBuffs.hasteMult;

  const hp = Math.max(0, Math.ceil(combatPlayer.hp));
  const maxHp = Math.max(1, combatPlayer.maxHp);
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const lowHp = hpPct < 30;
  const hpBarFill =
    hpPct > 55
      ? 'from-emerald-600 to-emerald-400'
      : hpPct > 25
        ? 'from-amber-600 to-amber-400'
        : 'from-rose-600 to-rose-400';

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

  // Timed Combat Effects (positive left, negative right; never sub-second states)
  const positiveEffects: TimedEffectChip[] = [];
  const negativeEffects: TimedEffectChip[] = [];
  if (combatPlayer.hasteUntil > tickNow) {
    positiveEffects.push({
      key: 'haste',
      emoji: '⚡',
      label: 'Haste',
      remMs: combatPlayer.hasteUntil - tickNow,
      tone: 'emerald',
    });
  }
  if (combatPlayer.warCryUntil > tickNow) {
    positiveEffects.push({
      key: 'warcry',
      emoji: '📣',
      label: 'War Cry',
      remMs: combatPlayer.warCryUntil - tickNow,
      tone: 'amber',
    });
  }
  if (combatPlayer.steadfastUntil > tickNow) {
    positiveEffects.push({
      key: 'steadfast',
      emoji: '🛡️',
      label: 'Steadfast',
      remMs: combatPlayer.steadfastUntil - tickNow,
      tone: 'emerald',
    });
  }
  if (combatPlayer.bloodthirstHits > 0) {
    positiveEffects.push({
      key: 'bloodthirst',
      emoji: '🩸',
      label: 'Bloodthirst',
      stacks: combatPlayer.bloodthirstHits,
      tone: 'amber',
    });
  }
  if (combatPlayer.fortuneHits > 0) {
    const face = combatPlayer.fortuneFace > 0 ? ` (${combatPlayer.fortuneFace})` : '';
    positiveEffects.push({
      key: 'fortune',
      emoji: '🎲',
      label: `Fortune${face}`,
      stacks: combatPlayer.fortuneHits,
      tone: 'amber',
    });
  }
  if (combatPlayer.snareUntil > tickNow) {
    negativeEffects.push({
      key: 'snare',
      emoji: '❄️',
      label: 'Snare',
      remMs: combatPlayer.snareUntil - tickNow,
      tone: 'rose',
    });
  }
  if ((combatPlayer.rootUntil ?? 0) > tickNow) {
    negativeEffects.push({
      key: 'root',
      emoji: '⛓️',
      label: 'Root',
      remMs: (combatPlayer.rootUntil ?? 0) - tickNow,
      tone: 'rose',
    });
  }

  // Track initial durations for radial sweeps; clear expired keys
  const activeDurationKeys = new Set<string>();
  for (const fx of [...positiveEffects, ...negativeEffects]) {
    if (fx.remMs !== undefined) {
      activeDurationKeys.add(fx.key);
      const prevMax = effectMaxMsRef.current.get(fx.key) ?? 0;
      if (fx.remMs > prevMax) {
        effectMaxMsRef.current.set(fx.key, fx.remMs);
      }
    }
  }
  for (const key of effectMaxMsRef.current.keys()) {
    if (!activeDurationKeys.has(key)) effectMaxMsRef.current.delete(key);
  }

  const activeRunBuffs = RUN_BUFF_IDS.filter((id) => (combatPlayer.runBuffs?.[id] ?? 0) > 0);
  const hasTimedRow =
    positiveEffects.length > 0 ||
    negativeEffects.length > 0 ||
    combatPlayer.fainted ||
    Boolean(nearbyFaintedAlly) ||
    activeRunBuffs.length > 0;

  // Floating Contextual Weapon Gauge (shown only when active weapon has a resource/combo/charge)
  const stance = combatPlayer.stance;
  const hammerMax = COMBAT_TUNING.hammer.heatMax;
  const showHammerGauge = stance === 'cindermaw';
  const showBlasterGauge = stance === 'starbow';
  const showBombGauge = stance === 'hearth-mender';
  const comboPipCount =
    stance === 'lantern-blade' || stance === 'raven-glaive'
      ? 3
      : stance === 'ember-axe'
        ? 2
        : 0;
  const showComboGauge = comboPipCount > 0 && activeComboStep > 0;
  const showWeaponGauge =
    chargeProgress > 0 || showHammerGauge || showBlasterGauge || showBombGauge || showComboGauge;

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

  const renderEffectTile = (fx: TimedEffectChip) => {
    const borderClass =
      fx.tone === 'emerald'
        ? 'border-emerald-400/80'
        : fx.tone === 'amber'
          ? 'border-amber-400/80'
          : 'border-rose-400/85';
    const expiring = fx.remMs !== undefined && fx.remMs <= 2000;
    const maxMs = fx.remMs !== undefined ? Math.max(fx.remMs, effectMaxMsRef.current.get(fx.key) ?? fx.remMs) : 1;
    const sweepDeg = fx.remMs !== undefined ? Math.round(((maxMs - fx.remMs) / Math.max(1, maxMs)) * 360) : 0;
    const badgeText =
      fx.remMs !== undefined
        ? `${Math.max(1, Math.ceil(fx.remMs / 1000))}s`
        : fx.stacks !== undefined
          ? `×${fx.stacks}`
          : '';
    const tooltip =
      fx.remMs !== undefined
        ? `${fx.label} · ${Math.max(1, Math.ceil(fx.remMs / 1000))}s`
        : fx.stacks !== undefined
          ? `${fx.label} ×${fx.stacks}`
          : fx.label;

    return (
      <div
        key={fx.key}
        title={tooltip}
        className={`relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-lg border-[1.5px] bg-[#131722]/90 shadow-md ${borderClass} ${
          expiring ? 'effect-expiring' : ''
        }`}
      >
        <span className="text-sm leading-none">{fx.emoji}</span>
        {fx.remMs !== undefined && sweepDeg > 0 && (
          <span
            className="pointer-events-none absolute inset-0"
            style={{
              background: `conic-gradient(rgba(15, 23, 42, 0.72) ${sweepDeg}deg, transparent 0deg)`,
            }}
          />
        )}
        {badgeText && (
          <span className="pointer-events-none absolute bottom-0 right-0.5 text-[9px] font-extrabold leading-none tabular-nums text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {badgeText}
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      {/* BOTTOM-CENTER FRAMELESS COMBAT ACTION CLUSTER */}
      <section
        id="combat-cluster"
        aria-label="Combat HUD"
        className="pointer-events-auto fixed bottom-3 left-1/2 z-20 flex w-[370px] max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-col gap-1.5 sm:w-[420px]"
      >
        {/* 1. Collapsible Timed Effects, Dizzy/Revive & Run Buffs Row (0px when empty) */}
        {hasTimedRow && (
          <div
            id="timed-effects-row"
            className="flex items-center justify-between gap-2"
          >
            <div id="buffs-tray" className="flex flex-wrap items-center gap-1.5">
              {positiveEffects.map(renderEffectTile)}
              {combatPlayer.fainted && (
                <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-amber-300/50 bg-[#131722]/90 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-amber-200 shadow">
                  Dizzy · {faintSecs}s
                </span>
              )}
              {nearbyFaintedAlly && (
                <button
                  type="button"
                  onClick={() => onCheerRevive(nearbyFaintedAlly.connectionId)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-amber-300/65 bg-amber-500/25 px-2 text-[11px] font-extrabold text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.35)] backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-amber-400/35"
                >
                  <span>✨</span>
                  <span className="max-w-[110px] truncate">
                    {reviveLabel} {nearbyFaintedAlly.username}
                  </span>
                </button>
              )}
              {activeRunBuffs.map((id) => {
                const stacks = combatPlayer.runBuffs?.[id] ?? 0;
                return (
                  <span
                    key={id}
                    title={RUN_BUFFS[id].label}
                    className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/40 bg-[#131722]/85 px-2 py-0.5 text-[10px] font-extrabold text-amber-200 shadow"
                  >
                    {RUN_BUFFS[id].label.split(' ')[0]}
                    {stacks > 1 && <span className="tabular-nums opacity-80">×{stacks}</span>}
                  </span>
                );
              })}
            </div>
            <div id="debuffs-tray" className="flex flex-row-reverse items-center gap-1.5">
              {negativeEffects.map(renderEffectTile)}
            </div>
          </div>
        )}

        {/* 2. Floating Contextual Weapon Gauge & Hold-Charge Hairline */}
        {showWeaponGauge && (
          <div className="flex flex-col items-center gap-1">
            {chargeProgress > 0 && (
              <div className="h-1.5 w-40 overflow-hidden rounded-full border border-amber-300/40 bg-[#131722]/90 shadow">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    chargeReady
                      ? 'animate-pulse bg-yellow-300 shadow-[0_0_12px_rgba(253,224,71,0.95)]'
                      : 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300'
                  }`}
                  style={{ width: `${Math.round(chargeProgress * 100)}%` }}
                />
              </div>
            )}

            {showHammerGauge && (
              <div
                id="weapon-gauge"
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 backdrop-blur-md ${
                  combatPlayer.heat >= hammerMax
                    ? 'border-orange-400/75 bg-orange-950/80 shadow-[0_0_14px_rgba(249,115,22,0.45)]'
                    : 'border-slate-700/60 bg-[#131722]/85'
                }`}
              >
                <div className="flex items-center gap-1">
                  {Array.from({ length: hammerMax }, (_, idx) => {
                    const lit = idx < combatPlayer.heat;
                    return (
                      <span
                        key={idx}
                        className={`h-2.5 w-2.5 rounded-full transition-all ${
                          lit
                            ? `bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.95)]${
                                combatPlayer.heat >= hammerMax ? ' animate-pulse' : ''
                              }`
                            : 'bg-slate-700/90'
                        }`}
                      />
                    );
                  })}
                </div>
                <span
                  className={`ml-0.5 text-[10px] font-extrabold tabular-nums ${
                    combatPlayer.heat >= hammerMax ? 'text-orange-200' : 'text-amber-300'
                  }`}
                >
                  {combatPlayer.heat >= hammerMax
                    ? `MAX HEAT ${combatPlayer.heat}/${hammerMax}`
                    : `Heat ${combatPlayer.heat}/${hammerMax}`}
                </span>
              </div>
            )}

            {showBlasterGauge && (
              <div
                id="weapon-gauge"
                className="flex items-center gap-1.5 rounded-full border border-slate-700/60 bg-[#131722]/85 px-2.5 py-0.5 backdrop-blur-md"
              >
                <div className="flex items-center gap-1">
                  {Array.from({ length: maxAmmo }, (_, idx) => {
                    const filled = !isReloading && idx < currentAmmo;
                    return (
                      <span
                        key={idx}
                        className={`h-2 w-3 rounded-full transition-all ${
                          isReloading
                            ? 'animate-pulse bg-amber-300/70'
                            : filled
                              ? WEAPON_SLOTS.starbow.pipActive
                              : 'bg-slate-700/90'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="ml-0.5 text-[10px] font-extrabold tabular-nums text-sky-200">
                  {isReloading ? 'Reload' : `${currentAmmo}/${maxAmmo}`}
                </span>
              </div>
            )}

            {showBombGauge && (
              <div
                id="weapon-gauge"
                className="flex items-center gap-1.5 rounded-full border border-slate-700/60 bg-[#131722]/85 px-2.5 py-0.5 backdrop-blur-md"
              >
                <div className="flex items-center gap-1">
                  {Array.from({ length: BOMB_CONFIG.maxActive }, (_, idx) => {
                    const isReady = idx < readyBombs;
                    return (
                      <span
                        key={idx}
                        className={`h-2.5 w-2.5 rounded-full transition-all ${
                          isReady
                            ? WEAPON_SLOTS['hearth-mender'].pipActive
                            : 'animate-pulse bg-amber-400/80 shadow-[0_0_6px_rgba(251,191,36,0.7)]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="ml-0.5 text-[10px] font-extrabold tabular-nums text-emerald-200">
                  {readyBombs}/{BOMB_CONFIG.maxActive}
                </span>
              </div>
            )}

            {showComboGauge && (
              <div
                id="weapon-gauge"
                className="flex items-center gap-1 rounded-full border border-slate-700/60 bg-[#131722]/85 px-2.5 py-1 backdrop-blur-md"
              >
                {Array.from({ length: comboPipCount }, (_, idx) => {
                  const step = idx + 1;
                  const lit = activeComboStep >= step;
                  const isFinisher = step === comboPipCount && activeComboStep === comboPipCount;
                  return (
                    <span
                      key={step}
                      className={`h-1.5 w-5 rounded-full transition-all ${
                        isFinisher
                          ? 'bg-yellow-300 shadow-[0_0_8px_rgba(253,224,71,0.95)]'
                          : lit
                            ? WEAPON_SLOTS[stance].pipActive
                            : 'bg-slate-700/90'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 3. Vitals Row (Wide HP ~65% + Energy Shield ~35%) */}
        <div className="flex items-center gap-2">
          {/* HP Bar */}
          <div
            className={`relative h-6 flex-[65] overflow-hidden rounded-lg border bg-[#131722]/90 shadow-md transition-all ${
              lowHp ? 'low-hp-pulse border-rose-400/80' : 'border-emerald-500/50'
            }`}
          >
            <div
              className={`h-full bg-gradient-to-r transition-[width] duration-150 ${hpBarFill}`}
              style={{ width: `${hpPct}%` }}
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-2.5 text-[11px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              <span>HP</span>
              <span className="font-mono tabular-nums">
                {hp} / {maxHp}
              </span>
            </div>
          </div>

          {/* Energy Shield Bar */}
          <div
            className={`relative h-6 flex-[35] overflow-hidden rounded-lg border shadow-md transition-all ${
              shieldBroken
                ? 'animate-pulse border-rose-400/80 bg-rose-950/85'
                : isShieldActive
                  ? 'border-cyan-300/85 bg-[#131722]/90 ring-1 ring-cyan-300/65 shadow-[0_0_12px_rgba(34,211,238,0.55)]'
                  : 'border-cyan-500/45 bg-[#131722]/90'
            }`}
          >
            {!shieldBroken && (
              <div
                className={`h-full bg-gradient-to-r transition-[width] duration-150 ${
                  shieldPct < 50 ? 'from-amber-600 to-amber-400' : 'from-cyan-600 to-sky-400'
                }`}
                style={{ width: `${shieldPct}%` }}
              />
            )}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-2 text-[11px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              {shieldBroken ? (
                <span className="mx-auto font-mono tabular-nums text-rose-200">
                  💥 {shieldBrokenSecs}s
                </span>
              ) : (
                <>
                  <Shield className="h-3 w-3 shrink-0 text-cyan-100" />
                  <span className="font-mono tabular-nums">
                    {shieldHp}/{shieldMaxHp}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 4. Action Row (Asymmetric Weapons + Hero Q/R + Stacked RMB/SPC Utility Chips) */}
        <div className="flex items-end justify-between gap-2">
          {/* Asymmetric Weapon Switcher (No Lv.X badges) */}
          <div className="flex items-end gap-1.5">
            {build.weapons.map((id, idx) => {
              const meta = WEAPON_SLOTS[id];
              const active = combatPlayer.stance === id;

              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSwitchStance(id)}
                  className={`relative flex cursor-pointer flex-col items-center justify-center rounded-xl transition-all active:scale-95 ${
                    active
                      ? 'h-[58px] w-[78px] border-2 border-[#f5c518] bg-[#1b2130]/95 shadow-[0_0_16px_rgba(245,197,24,0.22)]'
                      : 'h-[48px] w-[62px] border border-slate-700/70 bg-[#131722]/85 opacity-75 hover:bg-[#1b2130] hover:opacity-100'
                  }`}
                >
                  <span
                    className={`pointer-events-none absolute left-1.5 top-1 text-[10px] leading-none ${
                      active ? 'font-extrabold text-[#f5c518]' : 'font-bold text-slate-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className={active ? 'text-xl leading-none' : 'text-base leading-none'}>
                    {meta.emoji}
                  </span>
                  <span
                    className={`mt-0.5 leading-none ${
                      active
                        ? 'text-[11px] font-bold text-white'
                        : 'text-[10px] font-semibold text-slate-300'
                    }`}
                  >
                    {meta.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Hero Q & R Ability Tiles (58×58px with conic-gradient sweep & ready flash) */}
          <div className="flex items-center gap-2">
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
              const cdSweepDeg = onCd
                ? Math.min(360, Math.round((cdRemMs / Math.max(1, cdTotalMs)) * 360))
                : 0;
              const disabled = !ability || onCd || combatPlayer.fainted;
              const free =
                !ability &&
                hasFreeAbility(combatPlayer.stance, build.abilities[combatPlayer.stance] ?? [], combatProgress?.masteryXp ?? {});
              const flashing = readyFlashUntil[slot] > tickNow;

              return (
                <AbilityTooltip
                  key={keycap}
                  ability={ability}
                  id={`ability-tip-${keycap}`}
                  offsetClass="mb-10"
                  footer={ability ? `${keycap} · ${Math.round(cdTotalMs / 100) / 10}s cooldown` : undefined}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onCastAbility(slot)}
                    aria-label={ability?.name ?? `${keycap} ${free ? 'Free' : 'Locked'}`}
                    aria-describedby={ability ? `ability-tip-${keycap}` : undefined}
                    className={`relative flex h-[58px] w-[58px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl transition-all ${
                      flashing ? 'ability-ready-flash' : ''
                    } ${
                      !ability
                        ? `cursor-not-allowed border border-dashed bg-[#131722]/75 ${
                            free ? 'border-sky-300/45 text-sky-200' : 'border-slate-700/60 text-slate-600'
                          }`
                        : disabled
                          ? 'cursor-not-allowed border-2 border-slate-700/70 bg-[#131722]/90 text-slate-400'
                          : 'cursor-pointer border-2 border-sky-400/70 bg-[#1b2130]/95 text-slate-100 shadow-lg hover:border-sky-300 hover:bg-[#242c40] active:scale-95'
                    }`}
                  >
                    <span className="pointer-events-none absolute left-1.5 top-0.5 z-20 text-[10px] font-extrabold leading-none text-sky-300">
                      {keycap}
                    </span>
                    {ability ? (
                      <>
                        <span className="z-10 text-xl leading-none">{ability.emoji}</span>
                        <span className="z-10 mt-0.5 max-w-[50px] truncate text-[10px] font-semibold leading-none text-slate-100">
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
                          className="pointer-events-none absolute inset-0 z-20"
                          style={{
                            background: `conic-gradient(rgba(15, 23, 42, 0.78) ${cdSweepDeg}deg, transparent 0deg)`,
                          }}
                        />
                        <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center text-base font-extrabold tabular-nums text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {Math.ceil(cdRemMs / 1000)}
                        </span>
                      </>
                    )}
                  </button>
                </AbilityTooltip>
              );
            })}
          </div>

          {/* Compact Stacked Utility Chips (RMB Shield & SPC Dash) */}
          <div className="flex w-[76px] flex-col gap-1.5">
            <button
              type="button"
              disabled={combatPlayer.fainted || shieldBroken}
              aria-label="Raise Shield"
              aria-pressed={isShieldActive}
              onPointerDown={handleShieldDown}
              onPointerUp={handleShieldUp}
              onPointerLeave={handleShieldUp}
              onPointerCancel={handleShieldUp}
              className={`relative flex h-[26px] items-center justify-between overflow-hidden rounded-lg border px-2 text-[11px] font-semibold transition-all ${
                combatPlayer.fainted || shieldBroken
                  ? 'cursor-not-allowed border-rose-400/45 bg-rose-950/70 text-rose-200'
                  : isShieldActive
                    ? 'cursor-pointer border-cyan-300/85 bg-cyan-500/25 text-cyan-50 ring-1 ring-cyan-300/60 shadow-[0_0_12px_rgba(34,211,238,0.5)]'
                    : 'cursor-pointer border-slate-700/70 bg-[#131722]/90 text-slate-200 hover:border-cyan-400/50 hover:bg-[#1b2130] active:scale-95'
              }`}
            >
              <span className="z-10 text-[9px] font-bold text-slate-400">RMB</span>
              <span className="z-10 text-xs leading-none">
                {shieldBroken ? `${(shieldBrokenRemMs / 1000).toFixed(1)}s` : '🛡️'}
              </span>
              {shieldBroken && (
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 bg-rose-500/35 transition-[width] duration-75"
                  style={{ width: `${shieldBrokenSweepPct}%` }}
                />
              )}
            </button>

            <button
              type="button"
              disabled={combatPlayer.fainted || dodgeOnCd}
              onClick={onDodge}
              aria-label="Dodge Roll"
              className={`relative flex h-[26px] items-center justify-between overflow-hidden rounded-lg border px-2 text-[11px] font-semibold transition-all ${
                combatPlayer.fainted || dodgeOnCd
                  ? 'cursor-not-allowed border-slate-700/60 bg-[#131722]/85 text-slate-400'
                  : 'cursor-pointer border-slate-700/70 bg-[#131722]/90 text-slate-200 hover:border-sky-400/50 hover:bg-[#1b2130] active:scale-95'
              }`}
            >
              <span className="z-10 text-[9px] font-bold text-slate-400">SPC</span>
              <span className="z-10 font-mono text-xs leading-none tabular-nums">
                {dodgeOnCd ? `${(dodgeRemMs / 1000).toFixed(1)}s` : '💨'}
              </span>
              {dodgeOnCd && (
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 bg-sky-500/35 transition-[width] duration-75"
                  style={{ width: `${dodgeSweepPct}%` }}
                />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* BOTTOM-RIGHT MINIMAL CONTROLS (?) POPOVER */}
      <div
        ref={controlsRef}
        className="pointer-events-auto fixed bottom-3 right-3 z-20 flex flex-col items-end gap-2"
      >
        {controlsOpen && (
          <div
            id="controls-popover"
            role="dialog"
            aria-label="Combat Controls"
            className="w-56 rounded-xl border border-slate-700/80 bg-[#131722]/95 p-3 text-xs shadow-2xl backdrop-blur-md"
          >
            <div className="mb-2 font-bold text-white">Combat Controls</div>
            <div className="space-y-1.5 text-slate-300">
              {COMBAT_CONTROLS.map((row) => (
                <div key={row.keycap} className="flex items-center justify-between gap-2">
                  <span>{row.label}</span>
                  <kbd className="rounded bg-[#1b2130] px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                    {row.keycap}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setControlsOpen((prev) => !prev)}
          aria-expanded={controlsOpen}
          aria-label="Controls"
          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-lg backdrop-blur-md transition-colors ${
            controlsOpen
              ? 'border-sky-400/50 bg-[#1b2130] text-white'
              : 'border-slate-700/70 bg-[#131722]/90 text-slate-200 hover:bg-[#1b2130] hover:text-white'
          }`}
        >
          Controls (?)
        </button>
      </div>
    </>
  );
}
