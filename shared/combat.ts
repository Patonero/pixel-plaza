import type { AwardCardId, LightingPreset, RoomEventId, RoomKind, RunBuffId, RunRank, TwistMutatorId } from './dungeons.js';
import { PLAYER_SPEED, type ArenaTemplateId } from './world.js';
import type { AffixId } from './affixes.js';
import type { ElementId } from './keywords.js';

/** 6 Atomic EffectDef Primitives — all player skills, buffs & boss attacks compose strictly from these */
export type EffectKind = 'damage' | 'heal' | 'shield' | 'haste' | 'snare' | 'parry_window' | 'root';

export interface EffectDef {
  kind: EffectKind;
  amount: number; // base damage/heal/shield, or fractional speed delta (0.3 = +30% haste / -30% snare)
  durationMs?: number; // for shield, haste, snare, parry_window
  target?: 'enemy' | 'ally' | 'self';
  reviveFainted?: boolean;
}

export type AbilityShape = 'arc' | 'circle' | 'ring' | 'line' | 'cone' | 'self';

export interface AbilityDef {
  id: string;
  name: string;
  emoji: string;
  shape: AbilityShape;
  range: number; // cast offset distance from caster toward aim (0 for self-centered)
  radius: number; // AoE radius / arc reach / line length
  innerRadius?: number; // safe-center radius for 'ring'
  width?: number; // line half-width (px) OR arc/cone half-angle (degrees)
  telegraphMs: number; // 0 for instant player hits; 600..1100ms painted canvas telegraphs for enemies
  /** Covers the whole room: walking out is impossible, the counter is a dodge (wind-up floor uses 0 px) */
  roomWide?: boolean;
  /** Stagger check (#221): the party must deal dungeonRun.castCheck poise before it resolves, or eat the hit */
  breakable?: boolean;
  /** Telegraph sequence (#218): one cast spawns every step; a step shows as a preview until its delay passes */
  sequence?: readonly SequenceStep[];
  cooldownMs: number;
  effects: readonly EffectDef[];
  visual: string;
  /** Player casters: knockback px on enemies. Enemy casters (#223): push px on players hit, away from the origin (lines: off the axis); negative pulls */
  knockback?: number;
  stagger?: number;
  chill?: number;
}

/** Worst-case distance (px) a player inside the shape must walk to leave it. */
export function telegraphEscapePx(ability: AbilityDef): number {
  if (ability.roomWide) return 0;
  switch (ability.shape) {
    case 'line':
      return ability.width ?? 24;
    case 'ring': {
      const inner = ability.innerRadius ?? ability.radius * 0.45;
      return (ability.radius - inner) / 2;
    }
    case 'arc':
    case 'cone': {
      // On the axis at distance d: escape = min(R - d, d * sin(half)); worst d gives R s / (1 + s)
      const half = (ability.width ?? 50) * (Math.PI / 180);
      const s = half >= Math.PI / 2 ? 1 : Math.sin(half);
      return (ability.radius * s) / (1 + s);
    }
    default:
      return ability.radius;
  }
}

/** Shortest fair wind-up: reaction + input (baseMs) + time to walk out of the shape (#216). */
export function minWindupMs(ability: AbilityDef, baseMs: number): number {
  return Math.round(baseMs + (1000 * telegraphEscapePx(ability)) / PLAYER_SPEED);
}

/** One telegraph of a sequence: an existing ability, started delayMs after the cast, rotated and pushed out along the aim */
export interface SequenceStep {
  abilityId: string;
  delayMs: number;
  angleDeg?: number;
  offsetPx?: number;
}

/** Surge beats in order (#220); SURGE_EXTRA_BEAT is appended at dungeonRun.surge.extraBeatAtPlayers or more */
export const SURGE_BEATS = ['surge-beat-cross', 'surge-beat-star', 'surge-beat-mixed', 'surge-beat-signature'] as const;
export const SURGE_EXTRA_BEAT = 'surge-beat-star';

export type StanceId =
  | 'lantern-blade'
  | 'starbow'
  | 'hearth-mender'
  | 'frost-staff'
  | 'ember-axe'
  | 'raven-glaive'
  | 'cindermaw';

export const STANCE_IDS = [
  'lantern-blade',
  'starbow',
  'hearth-mender',
  'frost-staff',
  'ember-axe',
  'raven-glaive',
  'cindermaw',
] as const;

export interface StanceDef {
  id: StanceId;
  name: string;
  shortName: string;
  emoji: string;
  accentColor: string;
  /** Short 1-line weapon role summary shown in the Armory detail header */
  tagline: string;
  /** Legacy pre-P3.4 kit (COMBAT_ABILITIES); empty for weapons added later */
  abilityIds: readonly string[];
}

export type GearSlot = 'weapon' | 'charm' | 'cloak';
export const GEAR_SLOTS = ['weapon', 'charm', 'cloak'] as const;

export interface CombatGearDef {
  id: string;
  name: string;
  emoji: string;
  slot: GearSlot;
  stance?: StanceId; // weapons determine active stance
  power: number;
  haste: number;
  spirit: number;
  cloakColor?: string; // visual canvas cape tint for cloaks
  weaponTrailColor?: string; // prestige animated weapon/cape shimmer color
  bindOnPickup?: boolean;
  unlockRequirement?: string; // short badge e.g. 'Crypt Clear' / 'Eclipse Clear'
}

/** Q = slot 0, E = slot 1 */
export type AbilitySlot = 0 | 1;
export type BuildAbilitySlots = [string | null, string | null];

/** Two-weapon build (§6.6). Abilities are kept for all 3 weapons so swapping a weapon in keeps its picks. */
export interface CombatBuild {
  weapons: [StanceId, StanceId];
  abilities: Record<StanceId, BuildAbilitySlots>;
}

export interface CombatLoadout {
  /** Active weapon gear id; its stance is always one of build.weapons */
  weaponId: string;
  charmId: string;
  cloakId: string;
  build: CombatBuild;
}

export type CombatGearIds = Pick<CombatLoadout, 'weaponId' | 'charmId' | 'cloakId'>;

export interface CombatStats {
  power: number; // scales damage & heal
  haste: number; // reduces ability cooldowns
  spirit: number; // scales shield & maxHp
  maxHp: number;
}

export const COMBAT_GEAR: readonly CombatGearDef[] = [
  // Weapons (3 starter stances — zero class lock-in!)
  {
    id: 'lantern-blade-starter',
    name: 'Lantern Blade',
    emoji: '⚔️',
    slot: 'weapon',
    stance: 'lantern-blade',
    power: 12,
    haste: 4,
    spirit: 4,
  },
  {
    id: 'starbow-starter',
    name: 'Starbow',
    emoji: '🏹',
    slot: 'weapon',
    stance: 'starbow',
    power: 11,
    haste: 7,
    spirit: 2,
  },
  {
    id: 'hearth-staff-starter',
    name: 'Hearth Bombs',
    emoji: '💣',
    slot: 'weapon',
    stance: 'hearth-mender',
    power: 8,
    haste: 5,
    spirit: 10,
  },
  // Charms
  {
    id: 'sunbeam-charm-gear',
    name: 'Sunbeam Charm',
    emoji: '☀️',
    slot: 'charm',
    power: 3,
    haste: 5,
    spirit: 3,
  },
  {
    id: 'breeze-talisman',
    name: 'Breeze Talisman',
    emoji: '🍃',
    slot: 'charm',
    power: 2,
    haste: 8,
    spirit: 2,
  },
  // Cloaks (render fluttering cape on canvas!)
  {
    id: 'traveler-cloak',
    name: 'Traveler Cloak',
    emoji: '🧥',
    slot: 'cloak',
    power: 2,
    haste: 2,
    spirit: 6,
    cloakColor: '#10b981',
  },
  {
    id: 'twilight-cloak',
    name: 'Twilight Cloak',
    emoji: '🌌',
    slot: 'cloak',
    power: 3,
    haste: 3,
    spirit: 8,
    cloakColor: '#818cf8',
  },
  // Tier 2 & Tier 3 Bind-on-Pickup Prestige Gear
  {
    id: 'crypt-cloak',
    name: 'Warden Cloak',
    emoji: '🛡️',
    slot: 'cloak',
    power: 5,
    haste: 4,
    spirit: 10,
    cloakColor: '#38bdf8',
    bindOnPickup: true,
    unlockRequirement: 'Sunken Crypt',
  },
  {
    id: 'eclipse-cloak',
    name: 'Eclipse Mantle',
    emoji: '🌑',
    slot: 'cloak',
    power: 7,
    haste: 6,
    spirit: 12,
    cloakColor: '#c084fc',
    weaponTrailColor: '#facc15',
    bindOnPickup: true,
    unlockRequirement: 'Eclipse Sanctum',
  },
  {
    id: 'starlit-blade',
    name: 'Starlit Blade',
    emoji: '🌟',
    slot: 'weapon',
    stance: 'lantern-blade',
    power: 16,
    haste: 6,
    spirit: 6,
    weaponTrailColor: '#fbbf24',
    bindOnPickup: true,
    unlockRequirement: 'Eclipse Sanctum',
  },
  // P3.4 weapons (appended: computeCombatStats falls back by index)
  {
    id: 'frost-staff-starter',
    name: 'Frost Staff',
    emoji: '🪄',
    slot: 'weapon',
    stance: 'frost-staff',
    power: 9,
    haste: 4,
    spirit: 8,
  },
  {
    id: 'ember-axe-starter',
    name: 'Ember Axe',
    emoji: '🪓',
    slot: 'weapon',
    stance: 'ember-axe',
    power: 15,
    haste: 1,
    spirit: 4,
  },
  {
    id: 'raven-glaive-starter',
    name: 'Raven Glaive',
    emoji: '🌙',
    slot: 'weapon',
    stance: 'raven-glaive',
    power: 12,
    haste: 3,
    spirit: 5,
  },
  {
    id: 'cindermaw-starter',
    name: 'Cindermaw',
    emoji: '🔨',
    slot: 'weapon',
    stance: 'cindermaw',
    power: 16,
    haste: 0,
    spirit: 4,
  },
] as const;

const GEAR_MAP = new Map<string, CombatGearDef>(COMBAT_GEAR.map((g) => [g.id, g]));

export function getCombatGearDef(id: string): CombatGearDef | undefined {
  return GEAR_MAP.get(id);
}

export function getDefaultWeaponForStance(stance: StanceId): CombatGearDef {
  return (
    COMBAT_GEAR.find((g) => g.slot === 'weapon' && g.stance === stance) ?? COMBAT_GEAR[0]!
  );
}

export function createDefaultCombatBuild(): CombatBuild {
  return {
    weapons: ['lantern-blade', 'starbow'],
    abilities: {
      'lantern-blade': ['lunge-strike', null],
      starbow: ['roll-reload', null],
      'hearth-mender': ['healing-mist', null],
      'frost-staff': ['frost-nova', null],
      'ember-axe': ['leap-slam', null],
      'raven-glaive': ['pole-vault', null],
      cindermaw: ['battering-charge', null],
    },
  };
}

export const DEFAULT_COMBAT_LOADOUT: CombatLoadout = {
  weaponId: 'lantern-blade-starter',
  charmId: 'sunbeam-charm-gear',
  cloakId: 'traveler-cloak',
  build: createDefaultCombatBuild(),
};

/** Sets the build and keeps the active weapon inside it (falls back to the first build weapon). */
export function applyCombatBuild(loadout: CombatGearIds, build: CombatBuild): CombatLoadout {
  const inBuild = build.weapons.includes(getLoadoutStance(loadout));
  return {
    weaponId: inBuild ? loadout.weaponId : getDefaultWeaponForStance(build.weapons[0]).id,
    charmId: loadout.charmId,
    cloakId: loadout.cloakId,
    build,
  };
}

export function computeCombatStats(loadout: CombatGearIds): CombatStats {
  const w = getCombatGearDef(loadout.weaponId) ?? COMBAT_GEAR[0]!;
  const c = getCombatGearDef(loadout.charmId) ?? COMBAT_GEAR[3]!;
  const k = getCombatGearDef(loadout.cloakId) ?? COMBAT_GEAR[5]!;
  const power = w.power + c.power + k.power;
  const haste = w.haste + c.haste + k.haste;
  const spirit = w.spirit + c.spirit + k.spirit;
  return {
    power,
    haste,
    spirit,
    maxHp: 90 + spirit * 2,
  };
}

export function getLoadoutStance(loadout: Pick<CombatLoadout, 'weaponId'>): StanceId {
  const w = getCombatGearDef(loadout.weaponId);
  return w?.stance ?? 'lantern-blade';
}

// Tunable combat numbers (dodge, cancel, sword charge, scaling, ...) live in combatTuning.ts
export const CHEER_REVIVE_RANGE = 96;

/** Spiral Knights Action Combat Archetypes & Feel Constants */
export type WeaponArchetype = 'sword' | 'blaster' | 'bomb' | 'staff' | 'axe' | 'glaive' | 'hammer';

export function getWeaponArchetype(stance: StanceId): WeaponArchetype {
  if (stance === 'starbow') return 'blaster';
  if (stance === 'hearth-mender') return 'bomb';
  if (stance === 'frost-staff') return 'staff';
  if (stance === 'ember-axe') return 'axe';
  if (stance === 'raven-glaive') return 'glaive';
  if (stance === 'cindermaw') return 'hammer';
  return 'sword';
}

/** One melee combo step (sword 3 steps, axe 2 steps, glaive 3 steps, hammer 2 steps) */
export interface SwordComboStepDef {
  step: 1 | 2 | 3;
  name: string;
  damage: number;
  radius: number;
  halfAngleDeg: number;
  lungeDistance: number;
  /** Delay from input to the hit (the raise). The action lock is windupMs + recoveryMs. */
  windupMs: number;
  recoveryMs: number;
  knockback: number;
  /** Poise damage dealt per hit (see enemy poise in combatTuning) */
  stagger: number;
  visual:
  | 'sword-c1'
  | 'sword-c2'
  | 'sword-c3'
  | 'axe-c1'
  | 'axe-c2'
  | 'glaive-c1'
  | 'glaive-c2'
  | 'glaive-c3'
  | 'hammer-c1'
  | 'hammer-c2';
  hitstopMs: number;
  shake: number;
  /** Glaive sweeps: 1 = clockwise on screen (aim-half to aim+half), -1 = counter-clockwise */
  sweepDir?: 1 | -1;
}

export const SWORD_COMBO_STEPS: readonly [
  SwordComboStepDef,
  SwordComboStepDef,
  SwordComboStepDef,
] = [
  {
    step: 1,
    name: 'Quick Slash',
    damage: 20,
    radius: 90,
    halfAngleDeg: 66,
    lungeDistance: 18,
    windupMs: 60,

    recoveryMs: 160,
    knockback: 24,
    stagger: 8,
    visual: 'sword-c1',
    hitstopMs: 0,
    shake: 2.0,
  },
  {
    step: 2,
    name: 'Cross Slash',
    damage: 25,
    radius: 96,
    halfAngleDeg: 74,
    lungeDistance: 22,
    windupMs: 70,

    recoveryMs: 190,
    knockback: 34,
    stagger: 10,
    visual: 'sword-c2',
    hitstopMs: 16,
    shake: 2.6,
  },
  {
    step: 3,
    name: 'Solar Cleave',
    damage: 40,
    radius: 108,
    halfAngleDeg: 135,
    lungeDistance: 32,
    windupMs: 110,

    recoveryMs: 370,
    knockback: 92,
    stagger: 20,
    visual: 'sword-c3',
    hitstopMs: 38,
    shake: 5.2,
  },
] as const;

/** Ember Axe 2-step heavy cleave. Steadfast is active during each swing's recovery (see COMBAT_TUNING.axe). */
export const AXE_COMBO_STEPS: readonly [SwordComboStepDef, SwordComboStepDef] = [
  {
    step: 1,
    name: 'Ember Cleave',
    damage: 36,
    radius: 104,
    halfAngleDeg: 85,
    lungeDistance: 16,
    windupMs: 130,

    recoveryMs: 570, // sustained DPS ~ sword; axe wins on per-hit, stagger, Steadfast
    knockback: 48,
    stagger: 18,
    visual: 'axe-c1',
    hitstopMs: 30,
    shake: 4.0,
  },
  {
    step: 2,
    name: 'Cinder Rend',
    damage: 54,
    radius: 112,
    halfAngleDeg: 110,
    lungeDistance: 26,
    windupMs: 200,

    recoveryMs: 700,
    knockback: 96,
    stagger: 30,
    visual: 'axe-c2',
    hitstopMs: 48,
    shake: 6.0,
  },
] as const;

/**
 * Raven Glaive 3-step spacing combo. radius = reach, measured from the lunge-offset origin.
 * Sweeps are dual-zone: blade band = outer COMBAT_TUNING.glaive.bladeFrac of the reach, haft = inside it.
 * sweepDir: 1 = arc runs from aim-halfAngle to aim+halfAngle (canvas angles, clockwise on screen), -1 = reverse.
 * Snap Thrust has no sweepDir and always hits as blade.
 */
export const GLAIVE_COMBO_STEPS: readonly [SwordComboStepDef, SwordComboStepDef, SwordComboStepDef] = [
  {
    step: 1,
    name: 'Sweep',
    damage: 22,
    radius: 140,
    halfAngleDeg: 70,
    lungeDistance: 14,
    windupMs: 70,

    recoveryMs: 370,
    knockback: 30,
    stagger: 9,
    visual: 'glaive-c1',
    hitstopMs: 24,
    shake: 2.4,
    sweepDir: 1,
  },
  {
    step: 2,
    name: 'Reverse Sweep',
    damage: 24,
    radius: 140,
    halfAngleDeg: 70,
    lungeDistance: 14,
    windupMs: 70,

    recoveryMs: 410,
    knockback: 34,
    stagger: 10,
    visual: 'glaive-c2',
    hitstopMs: 26,
    shake: 2.6,
    sweepDir: -1,
  },
  {
    step: 3,
    name: 'Snap Thrust',
    damage: 36,
    radius: 168,
    halfAngleDeg: 12,
    lungeDistance: 6,
    windupMs: 110,

    recoveryMs: 490,
    knockback: 60,
    stagger: 16,
    visual: 'glaive-c3',
    hitstopMs: 34,
    shake: 3.4,
  },
] as const;

/**
 * Cindermaw 2-step siege combo: Drag Cleave -> Overhead Slam.
 * Slam: core circle (COMBAT_TUNING.hammer.slamCoreRadius) centred radius - core ahead of the player, plus a
 * weaker shockwave ring (slamRingRadius) around the same point. Each swing that lands adds 1 Furnace Maw Heat.
 */
export const HAMMER_COMBO_STEPS: readonly [SwordComboStepDef, SwordComboStepDef] = [
  {
    step: 1,
    name: 'Drag Cleave',
    damage: 30,
    radius: 110,
    halfAngleDeg: 80,
    lungeDistance: 14,
    windupMs: 150,

    recoveryMs: 480,
    knockback: 44,
    stagger: 20,
    visual: 'hammer-c1',
    hitstopMs: 36,
    shake: 4.2,
  },
  {
    step: 2,
    name: 'Overhead Slam',
    damage: 52,
    radius: 105,
    halfAngleDeg: 30,
    lungeDistance: 10,
    windupMs: 280,

    recoveryMs: 580,
    knockback: 50,
    stagger: 45,
    visual: 'hammer-c2',
    hitstopMs: 60,
    shake: 7.0,
  },
] as const;

/** Frost Staff: Frost Bolt (no clip) and Blizzard Orb (slow piercing orb, chills on contact and burst) */
export const STAFF_CONFIG = {
  shotCooldownMs: 380,
  boltSpeed: 560,
  boltRadius: 9,
  boltDamage: 12,
  boltKnockback: 10,
  boltLifetimeMs: 640,
  chargeTimeMs: 900,
  orbSpeed: 260,
  orbRadius: 18,
  orbDamage: 30,
  orbBlastRadius: 110,
  orbKnockback: 40,
  orbLifetimeMs: 1100,
} as const;

export const BLASTER_CONFIG = {
  clipSize: 3,
  shotCooldownMs: 260,
  reloadMs: 900,
  boltSpeed: 640,
  boltRadius: 9,
  boltDamage: 20,
  boltKnockback: 22,
  boltLifetimeMs: 620,
  chargeTimeMs: 750,
  chargeSpeed: 540,
  chargeRadius: 16,
  chargeDamage: 62,
  chargeBlastRadius: 96,
  chargeKnockback: 86,
  chargeLifetimeMs: 850,
} as const;

export const BOMB_CONFIG = {
  maxActive: 1,
  placeCooldownMs: 900,
  placeOffset: 26,
  fuseMs: 1050,
  radius: 85,
  damage: 32,
  allyHeal: 12,
  knockback: 96,
  chargeTimeMs: 850,
  chargeFuseMs: 1150,
  chargeRadius: 165,
  chargeDamage: 74,
  chargeAllyHeal: 30,
  chargeKnockback: 118,
  chargePullRadius: 195,
} as const;

export const SHIELD_CONFIG = {
  baseMaxHp: 60,
  spiritScale: 3,
  regenPerSec: 12,
  regenDelayMs: 2000,
  brokenDurationMs: 6000,
  perfectGuardWindowMs: 200,
  bumpRadius: 64,
  bumpKnockback: 86,
  bumpCooldownMs: 2000,
  moveSpeedMult: 0.55,
} as const;

export const PICKUP_MAGNET_RADIUS = 76;
export const PICKUP_COLLECT_RADIUS = 30;
export const PICKUP_LIFETIME_MS = 16_000;

export function getShieldMaxHp(spirit: number): number {
  return SHIELD_CONFIG.baseMaxHp + Math.max(0, spirit) * SHIELD_CONFIG.spiritScale;
}

/** Unified Ability Registry (Player Stances + Enemy/Boss Patterns) */
export const COMBAT_ABILITIES: Record<string, AbilityDef> = {
  // --- Lantern Blade ---
  'blade-slash': {
    id: 'blade-slash',
    name: 'Lantern Slash',
    emoji: '⚔️',
    shape: 'arc',
    range: 0,
    radius: 86,
    width: 68,
    telegraphMs: 0,
    cooldownMs: 480,
    effects: [{ kind: 'damage', amount: 22, target: 'enemy' }],
    visual: 'solar-slash',
  },
  'whirlwind-cleave': {
    id: 'whirlwind-cleave',
    name: 'Whirlwind',
    emoji: '🌀',
    shape: 'circle',
    range: 0,
    radius: 102,
    telegraphMs: 0,
    cooldownMs: 3200,
    effects: [{ kind: 'damage', amount: 38, target: 'enemy' }],
    visual: 'whirlwind',
  },
  'parry-ward': {
    id: 'parry-ward',
    name: 'Parry Ward',
    emoji: '🛡️',
    shape: 'self',
    range: 0,
    radius: 40,
    telegraphMs: 0,
    cooldownMs: 5200,
    effects: [
      { kind: 'parry_window', amount: 1, durationMs: 950, target: 'self' },
      { kind: 'shield', amount: 24, durationMs: 3500, target: 'self' },
    ],
    visual: 'parry-ward',
  },
  'solar-crescent': {
    id: 'solar-crescent',
    name: 'Solar Wave',
    emoji: '☀️',
    shape: 'line',
    range: 0,
    radius: 230,
    width: 34,
    telegraphMs: 0,
    cooldownMs: 8500,
    effects: [{ kind: 'damage', amount: 60, target: 'enemy' }],
    visual: 'solar-wave',
  },

  // --- Starbow ---
  'starlight-bolt': {
    id: 'starlight-bolt',
    name: 'Star Bolt',
    emoji: '✨',
    shape: 'line',
    range: 0,
    radius: 270,
    width: 24,
    telegraphMs: 0,
    cooldownMs: 500,
    effects: [{ kind: 'damage', amount: 20, target: 'enemy' }],
    visual: 'star-bolt',
  },
  'comet-beam': {
    id: 'comet-beam',
    name: 'Comet Beam',
    emoji: '☄️',
    shape: 'line',
    range: 0,
    radius: 320,
    width: 32,
    telegraphMs: 0,
    cooldownMs: 3600,
    effects: [{ kind: 'damage', amount: 44, target: 'enemy' }],
    visual: 'comet-beam',
  },
  'briar-snare': {
    id: 'briar-snare',
    name: 'Briar Snare',
    emoji: '🌿',
    shape: 'circle',
    range: 170,
    radius: 82,
    telegraphMs: 0,
    cooldownMs: 5800,
    effects: [
      { kind: 'damage', amount: 16, target: 'enemy' },
      { kind: 'snare', amount: 0.45, durationMs: 3500, target: 'enemy' },
    ],
    visual: 'briar-snare',
  },
  'starfall-barrage': {
    id: 'starfall-barrage',
    name: 'Starfall',
    emoji: '🌠',
    shape: 'circle',
    range: 190,
    radius: 112,
    telegraphMs: 0,
    cooldownMs: 9200,
    effects: [{ kind: 'damage', amount: 66, target: 'enemy' }],
    visual: 'starfall',
  },

  // --- Hearth Mender ---
  'ember-wisps': {
    id: 'ember-wisps',
    name: 'Ember Wisp',
    emoji: '🔥',
    shape: 'arc',
    range: 0,
    radius: 145,
    width: 55,
    telegraphMs: 0,
    cooldownMs: 520,
    effects: [{ kind: 'damage', amount: 18, target: 'enemy' }],
    visual: 'ember-wisps',
  },
  'warmth-pulse': {
    id: 'warmth-pulse',
    name: 'Warmth Pulse',
    emoji: '💛',
    shape: 'circle',
    range: 0,
    radius: 155,
    telegraphMs: 0,
    cooldownMs: 4000,
    effects: [
      { kind: 'heal', amount: 30, target: 'ally' },
      { kind: 'shield', amount: 22, durationMs: 4500, target: 'ally' },
    ],
    visual: 'warmth-pulse',
  },
  'breeze-haste': {
    id: 'breeze-haste',
    name: 'Breeze Aura',
    emoji: '🍃',
    shape: 'circle',
    range: 0,
    radius: 165,
    telegraphMs: 0,
    cooldownMs: 6500,
    effects: [{ kind: 'haste', amount: 0.3, durationMs: 5000, target: 'ally' }],
    visual: 'breeze-aura',
  },
  'revival-lantern': {
    id: 'revival-lantern',
    name: 'Revival Light',
    emoji: '🏮',
    shape: 'circle',
    range: 0,
    radius: 180,
    telegraphMs: 0,
    cooldownMs: 10000,
    effects: [
      { kind: 'heal', amount: 48, target: 'ally', reviveFainted: true },
      { kind: 'shield', amount: 20, durationMs: 4000, target: 'ally' },
    ],
    visual: 'revival-light',
  },

  // --- Data-Driven Enemy & Boss Telegraphed Abilities ---
  'wisp-bolt': {
    id: 'wisp-bolt',
    name: 'Wisp Bolt',
    emoji: '💠',
    shape: 'line',
    range: 0,
    radius: 210,
    width: 24,
    telegraphMs: 800,
    cooldownMs: 3200,
    effects: [{ kind: 'damage', amount: 16, target: 'enemy' }],
    visual: 'enemy-line',
  },
  'bramble-slam': {
    id: 'bramble-slam',
    name: 'Moss Slam',
    emoji: '🌿',
    shape: 'circle',
    range: 0,
    radius: 86,
    telegraphMs: 850,
    cooldownMs: 3600,
    effects: [
      { kind: 'damage', amount: 20, target: 'enemy' },
      { kind: 'snare', amount: 0.35, durationMs: 2200, target: 'enemy' },
    ],
    visual: 'enemy-circle',
  },
  'stag-antler-cone': {
    id: 'stag-antler-cone',
    name: 'Antler Sweep',
    emoji: '🦌',
    shape: 'cone',
    range: 0,
    radius: 150,
    width: 48,
    telegraphMs: 750,
    cooldownMs: 3400,
    effects: [{ kind: 'damage', amount: 30, target: 'enemy' }],
    visual: 'enemy-cone',
  },
  'stag-lantern-ring': {
    id: 'stag-lantern-ring',
    name: 'Lantern Ring',
    emoji: '🏮',
    shape: 'ring',
    range: 0,
    radius: 175,
    innerRadius: 72,
    telegraphMs: 1050,
    cooldownMs: 4200,
    effects: [{ kind: 'damage', amount: 34, target: 'enemy' }],
    visual: 'enemy-ring',
  },
  // --- Crypt run roster (#127) ---
  'skitter-nip': {
    id: 'skitter-nip',
    name: 'Bone Nip',
    emoji: '🦴',
    shape: 'circle',
    range: 0,
    radius: 54,
    telegraphMs: 620,
    cooldownMs: 2300,
    effects: [{ kind: 'damage', amount: 12, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'brute-cleave': {
    id: 'brute-cleave',
    name: 'Grave Cleave',
    emoji: '🪨',
    shape: 'cone',
    range: 0,
    radius: 125,
    width: 60,
    telegraphMs: 950,
    cooldownMs: 3800,
    knockback: 160,
    effects: [{ kind: 'damage', amount: 32, target: 'enemy' }],
    visual: 'enemy-cone',
  },
  'hexer-ring': {
    id: 'hexer-ring',
    name: 'Hex Ring',
    emoji: '🔮',
    shape: 'ring',
    range: 0,
    radius: 150,
    innerRadius: 60,
    telegraphMs: 1000,
    cooldownMs: 4000,
    effects: [
      { kind: 'damage', amount: 10, target: 'enemy' },
      { kind: 'snare', amount: 0.45, durationMs: 2400, target: 'enemy' },
    ],
    visual: 'enemy-ring',
  },
  // --- Sanctum run roster (#133) ---
  // Room event (#158): the floor runes flare under the party; fired by the room, not an enemy
  // Telegraph sequences (#218): step abilities + the casts that chain them
  'knight-swing': {
    id: 'knight-swing',
    name: 'Knight Swing',
    emoji: '🗡️',
    shape: 'cone',
    range: 0,
    radius: 120,
    width: 35,
    telegraphMs: 700,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 18, target: 'enemy' }],
    visual: 'enemy-cone',
  },
  'knight-combo': {
    id: 'knight-combo',
    name: 'Drowned Combo',
    emoji: '⚔️',
    shape: 'self',
    range: 0,
    radius: 220,
    telegraphMs: 0,
    cooldownMs: 4200,
    effects: [],
    visual: 'enemy-cone',
    sequence: [
      { abilityId: 'knight-swing', delayMs: 0, angleDeg: -35 },
      { abilityId: 'knight-swing', delayMs: 350, angleDeg: 35 },
      { abilityId: 'crypt-beam', delayMs: 700 },
    ],
  },
  'exa-burst': {
    id: 'exa-burst',
    name: 'Eclipse Burst',
    emoji: '💥',
    shape: 'circle',
    range: 0,
    radius: 44,
    telegraphMs: 700,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 16, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'sentinel-exaflare': {
    id: 'sentinel-exaflare',
    name: 'Eclipse March',
    emoji: '🌘',
    shape: 'self',
    range: 0,
    radius: 330,
    telegraphMs: 0,
    cooldownMs: 5000,
    effects: [],
    visual: 'enemy-circle',
    sequence: [
      { abilityId: 'exa-burst', delayMs: 0, offsetPx: 70 },
      { abilityId: 'exa-burst', delayMs: 280, offsetPx: 150 },
      { abilityId: 'exa-burst', delayMs: 560, offsetPx: 230 },
      { abilityId: 'exa-burst', delayMs: 840, offsetPx: 310 },
    ],
  },
  // Surge (#220): beat primitives. Damage is a share of max HP (dungeonRun.surge.hitMaxHpPct), so effects stay empty
  'surge-spoke': {
    id: 'surge-spoke',
    name: 'Surge Spoke',
    emoji: '⚡',
    shape: 'line',
    range: 0,
    radius: 900,
    width: 26,
    telegraphMs: 900,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-line',
  },
  'surge-core': {
    id: 'surge-core',
    name: 'Surge Core',
    emoji: '💥',
    shape: 'circle',
    range: 0,
    radius: 170,
    telegraphMs: 1000,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-circle',
  },
  'surge-fan': {
    id: 'surge-fan',
    name: 'Surge Fan',
    emoji: '🌘',
    shape: 'cone',
    range: 0,
    radius: 380,
    width: 45,
    telegraphMs: 900,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-cone',
  },
  'surge-beat-cross': {
    id: 'surge-beat-cross',
    name: 'Surge Cross',
    emoji: '🌀',
    shape: 'self',
    range: 0,
    radius: 0,
    telegraphMs: 0,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-line',
    sequence: [
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 0 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 90 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 180 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 270 },
    ],
  },
  'surge-beat-star': {
    id: 'surge-beat-star',
    name: 'Surge Star',
    emoji: '🌀',
    shape: 'self',
    range: 0,
    radius: 0,
    telegraphMs: 0,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-line',
    sequence: [
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 30 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 150 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 270 },
      { abilityId: 'surge-spoke', delayMs: 450, angleDeg: 90 },
      { abilityId: 'surge-spoke', delayMs: 450, angleDeg: 210 },
      { abilityId: 'surge-spoke', delayMs: 450, angleDeg: 330 },
    ],
  },
  'surge-beat-mixed': {
    id: 'surge-beat-mixed',
    name: 'Surge Burst',
    emoji: '🌀',
    shape: 'self',
    range: 0,
    radius: 0,
    telegraphMs: 0,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-line',
    sequence: [
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 45 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 135 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 225 },
      { abilityId: 'surge-spoke', delayMs: 0, angleDeg: 315 },
      { abilityId: 'surge-core', delayMs: 300, angleDeg: 0 },
    ],
  },
  'surge-beat-signature': {
    id: 'surge-beat-signature',
    name: 'Surge Fan',
    emoji: '🌀',
    shape: 'self',
    range: 0,
    radius: 0,
    telegraphMs: 0,
    cooldownMs: 0,
    effects: [],
    visual: 'enemy-line',
    sequence: [
      { abilityId: 'surge-fan', delayMs: 0, angleDeg: 0 },
      { abilityId: 'surge-fan', delayMs: 300, angleDeg: 90 },
      { abilityId: 'surge-fan', delayMs: 600, angleDeg: 180 },
    ],
  },
  // Stagger check (#221): long room-wide cast; enough poise cancels it and stuns the boss
  'boss-crush': {
    id: 'boss-crush',
    name: 'Crushing Toll',
    emoji: '🔔',
    shape: 'circle',
    range: 0,
    radius: 4000,
    roomWide: true,
    breakable: true,
    telegraphMs: 2600,
    cooldownMs: 3200,
    effects: [{ kind: 'damage', amount: 45, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  // Elite affixes (#222): room telegraphs, damage tunable like any enemy ability
  'affix-mortar': {
    id: 'affix-mortar',
    name: 'Mortar',
    emoji: '🎯',
    shape: 'circle',
    range: 0,
    radius: 50,
    telegraphMs: 900,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 12, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'affix-jailer': {
    id: 'affix-jailer',
    name: 'Jailer',
    emoji: '⛓️',
    shape: 'circle',
    range: 0,
    radius: 48,
    telegraphMs: 1200,
    cooldownMs: 0,
    effects: [{ kind: 'root', amount: 1, durationMs: 1000, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'affix-volatile': {
    id: 'affix-volatile',
    name: 'Volatile',
    emoji: '💥',
    shape: 'circle',
    range: 0,
    radius: 90,
    telegraphMs: 900,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 22, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  // Boss kits (#224): a fanned lance sequence, an in-then-out sequence and a shove into the phase hazards
  'warden-toll': {
    id: 'warden-toll',
    name: 'Lantern Toll',
    emoji: '🔔',
    shape: 'self',
    range: 0,
    radius: 280,
    telegraphMs: 0,
    cooldownMs: 4600,
    effects: [],
    visual: 'enemy-line',
    sequence: [
      { abilityId: 'crypt-beam', delayMs: 0, angleDeg: -50 },
      { abilityId: 'crypt-beam', delayMs: 450, angleDeg: 0 },
      { abilityId: 'crypt-beam', delayMs: 900, angleDeg: 50 },
    ],
  },
  'archon-core': {
    id: 'archon-core',
    name: 'Umbral Core',
    emoji: '⚫',
    shape: 'circle',
    range: 0,
    radius: 78,
    telegraphMs: 800,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 30, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'archon-umbra': {
    id: 'archon-umbra',
    name: 'Umbra',
    emoji: '🌘',
    shape: 'self',
    range: 0,
    radius: 215,
    telegraphMs: 0,
    cooldownMs: 4600,
    effects: [],
    visual: 'enemy-ring',
    sequence: [
      { abilityId: 'eclipse-nova-ring', delayMs: 0 },
      { abilityId: 'archon-core', delayMs: 1000 },
    ],
  },
  'boss-shove': {
    id: 'boss-shove',
    name: 'Shove',
    emoji: '💨',
    shape: 'circle',
    range: 0,
    radius: 120,
    telegraphMs: 900,
    cooldownMs: 3400,
    knockback: 200,
    effects: [{ kind: 'damage', amount: 12, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  // Boss add timer (#217): fires if shield adds still live; damage x surviving adds
  'boss-rally': {
    id: 'boss-rally',
    name: 'Rally',
    emoji: '📯',
    shape: 'circle',
    range: 0,
    radius: 4000,
    roomWide: true,
    telegraphMs: 1600,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 10, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'rune-pulse': {
    id: 'rune-pulse',
    name: 'Rune Pulse',
    emoji: '🔆',
    shape: 'circle',
    range: 0,
    radius: 72,
    telegraphMs: 1100,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 16, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  // Deepways trapped chest (#385): the burst before the loot
  'chest-trap': {
    id: 'chest-trap',
    name: 'Chest Trap',
    emoji: '💥',
    shape: 'circle',
    range: 0,
    radius: 90,
    telegraphMs: 900,
    cooldownMs: 0,
    effects: [{ kind: 'damage', amount: 18, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  'mote-flare': {
    id: 'mote-flare',
    name: 'Star Flare',
    emoji: '✴️',
    shape: 'circle',
    range: 0,
    radius: 56,
    telegraphMs: 600,
    cooldownMs: 2200,
    effects: [{ kind: 'damage', amount: 13, target: 'enemy' }],
    visual: 'enemy-circle',
  },
  // --- Tier 2 Sunken Crypt & Tier 3 Eclipse Sanctum Boss Abilities (100% Data-Driven!) ---
  'crypt-sweep': {
    id: 'crypt-sweep',
    name: 'Crypt Cleave',
    emoji: '🪓',
    shape: 'cone',
    range: 0,
    radius: 165,
    width: 55,
    telegraphMs: 900,
    cooldownMs: 3100,
    effects: [
      { kind: 'damage', amount: 44, target: 'enemy' },
      { kind: 'snare', amount: 0.3, durationMs: 2000, target: 'enemy' },
    ],
    visual: 'enemy-cone',
  },
  'crypt-beam': {
    id: 'crypt-beam',
    name: 'Sunken Lance',
    emoji: '💠',
    shape: 'line',
    range: 0,
    radius: 280,
    width: 30,
    telegraphMs: 800,
    cooldownMs: 3300,
    effects: [{ kind: 'damage', amount: 20, target: 'enemy' }],
    visual: 'enemy-line',
  },
  'eclipse-nova-ring': {
    id: 'eclipse-nova-ring',
    name: 'Eclipse Nova',
    emoji: '🌑',
    shape: 'ring',
    range: 0,
    radius: 215,
    innerRadius: 78,
    telegraphMs: 1000,
    cooldownMs: 3500,
    effects: [{ kind: 'damage', amount: 48, target: 'enemy' }],
    visual: 'enemy-ring',
  },
  'eclipse-cross-beam': {
    id: 'eclipse-cross-beam',
    name: 'Starlit Ray',
    emoji: '⚡',
    shape: 'line',
    range: 0,
    radius: 340,
    width: 34,
    telegraphMs: 700,
    cooldownMs: 2900,
    effects: [
      { kind: 'damage', amount: 38, target: 'enemy' },
      { kind: 'snare', amount: 0.35, durationMs: 2200, target: 'enemy' },
    ],
    visual: 'enemy-line',
  },
};

export const COMBAT_STANCES: Record<StanceId, StanceDef> = {
  'lantern-blade': {
    id: 'lantern-blade',
    name: 'Lantern Blade',
    shortName: 'Blade',
    emoji: '⚔️',
    accentColor: '#f59e0b',
    tagline: 'Agile generalist · Fast slashes, reliable mobility, and clean parries.',
    abilityIds: ['blade-slash', 'whirlwind-cleave', 'parry-ward', 'solar-crescent'],
  },
  starbow: {
    id: 'starbow',
    name: 'Starbow',
    shortName: 'Starbow',
    emoji: '🏹',
    accentColor: '#38bdf8',
    tagline: 'Ranged sharpshooter · Quick volleys, evasive rolls, and target marks.',
    abilityIds: ['starlight-bolt', 'comet-beam', 'briar-snare', 'starfall-barrage'],
  },
  'hearth-mender': {
    id: 'hearth-mender',
    name: 'Hearth Mender',
    shortName: 'Mender',
    emoji: '🏮',
    accentColor: '#34d399',
    tagline: 'Tactical bomber · Zone control, healing mist, and crowd pulls.',
    abilityIds: ['ember-wisps', 'warmth-pulse', 'breeze-haste', 'revival-lantern'],
  },
  'frost-staff': {
    id: 'frost-staff',
    name: 'Frost Staff',
    shortName: 'Staff',
    emoji: '🪄',
    accentColor: '#67e8f9',
    tagline: 'Cryo controller · Chill bursts, slowing zones, and shatter combos.',
    abilityIds: [],
  },
  'ember-axe': {
    id: 'ember-axe',
    name: 'Ember Axe',
    shortName: 'Axe',
    emoji: '🪓',
    accentColor: '#f97316',
    tagline: 'Heavy bruiser · Sweeping cleaves, war cries, and lifesteal.',
    abilityIds: [],
  },
  'raven-glaive': {
    id: 'raven-glaive',
    name: 'Raven Glaive',
    shortName: 'Glaive',
    emoji: '🌙',
    accentColor: '#cbd5e1',
    tagline: 'Spacing polearm · Long sweeping arcs and snap thrust finisher.',
    abilityIds: [],
  },
  cindermaw: {
    id: 'cindermaw',
    name: 'Cindermaw',
    shortName: 'Hammer',
    emoji: '🔨',
    accentColor: '#ef4444',
    tagline: 'Furnace hammer · Heat-fueled slams, wall pins, and burning craters.',
    abilityIds: [],
  },
};

/** Q/E weapon ability (§6.6). Shape/effects run through the shared ability pipeline; optional fields drive bespoke parts. */
export interface WeaponAbilityDef extends AbilityDef {
  /** One line for the hover tooltip: what it does + when to use it. {tokens}: see describeAbility */
  description: string;
  weapon: StanceId;
  /** Weapon mastery rank needed to equip (0 = always) */
  unlockRank: 0 | 2 | 4;
  /** Action lock after the cast (haste-scaled) */
  lockMs: number;
  knockback: number;
  stagger: number;
  /** Lunge Strike / Roll Reload move distance (px) */
  dashDistance?: number;
  /** Healing Mist / Gravity Well zone time, Hunter's Mark debuff time (ms) */
  durationMs?: number;
  /** Healing Mist heal interval (ms) */
  tickMs?: number;
  /** Sticky Bomb fuse (ms) and blast radius (px) */
  fuseMs?: number;
  blastRadius?: number;
  /** Gravity Well pull speed (px/s, scaled down for minibosses/bosses) */
  pullSpeed?: number;
  /** Hunter's Mark: extra damage taken by the marked enemy (0.25 = +25%) */
  markBonus?: number;
  /** Riposte Spin: damage multiplier within riposteWindowMs after a Perfect Guard */
  riposteWindowMs?: number;
  riposteMult?: number;
  /** Glacial Path: enemy move slow inside the zone (0.5 = -50%) */
  slowAmount?: number;
  /** Shatter: damage multiplier vs Frozen enemies */
  shatterMult?: number;
  /** War Cry: caster damage-taken reduction while active (0.2 = -20%) */
  damageReduction?: number;
  /** Bloodthirst: next `charges` axe hits heal healPct of damage dealt. Fortune's Roll: next `charges` glaive hits use the rolled mult */
  charges?: number;
  healPct?: number;
  /** Raven Call: each tick marks enemies inside (Hunter's Mark bonus) for this long (ms) */
  markMs?: number;
  /** Battering Charge: poise damage multiplier when the hit enemy is pinned against a wall */
  wallStaggerMult?: number;
  /** Crater of Doom: burn damage per tick inside the pit (the impact uses `effects`) */
  burnDamage?: number;
}

export const WEAPON_ABILITIES: Record<string, WeaponAbilityDef> = {
  // --- Sword ---
  'lunge-strike': {
    id: 'lunge-strike',
    name: 'Lunge Strike',
    description: 'Dash forward and slash.',
    emoji: '💨',
    weapon: 'lantern-blade',
    unlockRank: 0,
    shape: 'line', // hits along the dash path from the start point
    range: 0,
    radius: 140,
    width: 30,
    telegraphMs: 0,
    cooldownMs: 4000,
    lockMs: 350,
    knockback: 40,
    stagger: 15,
    dashDistance: 110,
    effects: [{ kind: 'damage', amount: 30, target: 'enemy' }],
    visual: 'lunge-strike',
  },
  'guard-breaker': {
    id: 'guard-breaker',
    name: 'Guard Breaker',
    description: 'Thrusts forward, dealing {damage} damage and dealing heavy stagger.',
    emoji: '🔨',
    weapon: 'lantern-blade',
    unlockRank: 2,
    shape: 'line',
    range: 0,
    radius: 120,
    width: 24,
    telegraphMs: 0,
    cooldownMs: 5000,
    lockMs: 400,
    knockback: 30,
    stagger: 45,
    effects: [{ kind: 'damage', amount: 14, target: 'enemy' }],
    visual: 'guard-breaker',
  },
  'riposte-spin': {
    id: 'riposte-spin',
    name: 'Riposte Spin',
    description: 'Deals {damage} damage in a circle. Deals {riposteMult}× damage if used right after a Perfect Guard.',
    emoji: '🌪️',
    weapon: 'lantern-blade',
    unlockRank: 4,
    shape: 'circle',
    range: 0,
    radius: 100,
    telegraphMs: 0,
    cooldownMs: 6000,
    lockMs: 450,
    knockback: 50,
    stagger: 20,
    riposteWindowMs: 800,
    riposteMult: 2,
    effects: [{ kind: 'damage', amount: 34, target: 'enemy' }],
    visual: 'riposte-spin',
  },
  // --- Blaster ---
  'roll-reload': {
    id: 'roll-reload',
    name: 'Roll Reload',
    description: 'Short roll that refills your clip.',
    emoji: '🔄',
    weapon: 'starbow',
    unlockRank: 0,
    shape: 'self',
    range: 0,
    radius: 24,
    telegraphMs: 0,
    cooldownMs: 6000,
    lockMs: 200,
    knockback: 0,
    stagger: 0,
    dashDistance: 70,
    effects: [],
    visual: 'roll-reload',
  },
  'scatter-shot': {
    id: 'scatter-shot',
    name: 'Scatter Shot',
    description: 'Short-range shot that deals {damage} damage in a cone and knocks them back.',
    emoji: '🎆',
    weapon: 'starbow',
    unlockRank: 2,
    shape: 'cone', // 5 bolts drawn by the client; one cone hit per enemy
    range: 0,
    radius: 190,
    width: 30,
    telegraphMs: 0,
    cooldownMs: 5000,
    lockMs: 350,
    knockback: 70,
    stagger: 20,
    effects: [{ kind: 'damage', amount: 40, target: 'enemy' }],
    visual: 'scatter-shot',
  },
  'hunters-mark': {
    id: 'hunters-mark',
    name: "Hunter's Mark",
    description: 'Marks an enemy for {durationS} seconds. Marked enemy takes +{markPct}% damage from all sources.',
    emoji: '🎯',
    weapon: 'starbow',
    unlockRank: 4,
    shape: 'line', // marks the nearest enemy on the line
    range: 0,
    radius: 320,
    width: 30,
    telegraphMs: 0,
    cooldownMs: 10000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    durationMs: 6000,
    markBonus: 0.25,
    effects: [],
    visual: 'hunters-mark',
  },
  // --- Bomb ---
  'healing-mist': {
    id: 'healing-mist',
    name: 'Healing Mist',
    description: 'Places a zone that heals other players. Heals {healAmount} health per {tickS}s for {durationS}s.',
    emoji: '💧', // 🌫️ (U+1F32B + VS16) rendered as a box in headless Chrome
    weapon: 'hearth-mender',
    unlockRank: 0,
    shape: 'circle', // zone at the aim point, at most `range` away
    range: 140,
    radius: 90,
    telegraphMs: 0,
    cooldownMs: 9000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    durationMs: 4000,
    tickMs: 1000,
    effects: [{ kind: 'heal', amount: 8, target: 'ally' }], // per tick, allies only
    visual: 'healing-mist',
  },
  'sticky-bomb': {
    id: 'sticky-bomb',
    name: 'Sticky Bomb',
    description: 'Throws a bomb that sticks to an enemy and explodes after {fuseS}s, dealing {damage} damage.',
    emoji: '🧲',
    weapon: 'hearth-mender',
    unlockRank: 2,
    shape: 'line', // sticks to the nearest enemy on the line
    range: 0,
    radius: 240,
    width: 36,
    telegraphMs: 0,
    cooldownMs: 7000,
    lockMs: 300,
    knockback: 30,
    stagger: 60,
    fuseMs: 700,
    blastRadius: 60,
    effects: [{ kind: 'damage', amount: 26, target: 'enemy' }],
    visual: 'sticky-bomb',
  },
  'gravity-well': {
    id: 'gravity-well',
    name: 'Gravity Well',
    description: 'A bomb that pulls enemies towards the center.',
    emoji: '🌀',
    weapon: 'hearth-mender',
    unlockRank: 4,
    shape: 'circle', // zone at the aim point, at most `range` away
    range: 200,
    radius: 120,
    telegraphMs: 0,
    cooldownMs: 9000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    durationMs: 1500,
    pullSpeed: 160,
    effects: [],
    visual: 'gravity-well',
  },
  // --- Frost Staff ---
  'frost-nova': {
    id: 'frost-nova',
    name: 'Frost Nova',
    description: 'Emits a cold burst around you that deals {damage} damage and builds Chill.',
    emoji: '❄️',
    weapon: 'frost-staff',
    unlockRank: 0,
    shape: 'circle',
    range: 0,
    radius: 110,
    telegraphMs: 0,
    cooldownMs: 8000,
    lockMs: 350,
    knockback: 40,
    stagger: 15,
    chill: 40,
    effects: [{ kind: 'damage', amount: 14, target: 'enemy' }],
    visual: 'frost-nova',
  },
  'glacial-path': {
    id: 'glacial-path',
    name: 'Glacial Path',
    description: 'Creates an icy zone for {durationS}s that slows enemies inside by {slowAmount}%.',
    emoji: '🧊',
    weapon: 'frost-staff',
    unlockRank: 2,
    shape: 'circle', // zone at the aim point, at most `range` away
    range: 160,
    radius: 90,
    telegraphMs: 0,
    cooldownMs: 10000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    durationMs: 5000,
    slowAmount: 0.5,
    effects: [],
    visual: 'glacial-path',
  },
  shatter: {
    id: 'shatter',
    name: 'Shatter',
    description: 'Deal {damage} in an area around you. Frozen enemies take {shatterMult}× damage.',
    emoji: '💎',
    weapon: 'frost-staff',
    unlockRank: 4,
    shape: 'circle',
    range: 0,
    radius: 130,
    telegraphMs: 0,
    cooldownMs: 9000,
    lockMs: 400,
    knockback: 30,
    stagger: 20,
    shatterMult: 2.5,
    effects: [{ kind: 'damage', amount: 24, target: 'enemy' }],
    visual: 'shatter',
  },
  // --- Ember Axe ---
  'leap-slam': {
    id: 'leap-slam',
    name: 'Leap Slam',
    description: 'Leap towards your target and hits everything where you land.',
    emoji: '💥',
    weapon: 'ember-axe',
    unlockRank: 0,
    shape: 'circle', // AoE at the landing point
    range: 0,
    radius: 90,
    telegraphMs: 0,
    cooldownMs: 8000,
    lockMs: 450,
    knockback: 60,
    stagger: 40,
    dashDistance: 160,
    effects: [{ kind: 'damage', amount: 40, target: 'enemy' }],
    visual: 'leap-slam',
  },
  'war-cry': {
    id: 'war-cry',
    name: 'War Cry',
    description: 'Roars to reduce damage taken by {damageReduction}% for {durationS} seconds.',
    emoji: '📯',
    weapon: 'ember-axe',
    unlockRank: 2,
    shape: 'self',
    range: 0,
    radius: 200,
    telegraphMs: 0,
    cooldownMs: 12000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    durationMs: 4000,
    damageReduction: 0.2,
    effects: [],
    visual: 'war-cry',
  },
  bloodthirst: {
    id: 'bloodthirst',
    name: 'Bloodthirst',
    description: 'Your next {charges} axe hits heal you for {healPct}% of the damage dealt.',
    emoji: '🩸',
    weapon: 'ember-axe',
    unlockRank: 4,
    shape: 'self',
    range: 0,
    radius: 30,
    telegraphMs: 0,
    cooldownMs: 12000,
    lockMs: 200,
    knockback: 0,
    stagger: 0,
    charges: 3,
    healPct: 0.25,
    effects: [],
    visual: 'bloodthirst',
  },
  // --- Raven Glaive ---
  'pole-vault': {
    id: 'pole-vault',
    name: 'Pole Vault',
    description: 'Vault towards your target, becoming untouchable for {durationS}s.',
    emoji: '🤸',
    weapon: 'raven-glaive',
    unlockRank: 0,
    shape: 'self', // no hit; moves toward the aim point (<= dashDistance) with i-frames for durationMs
    range: 0,
    radius: 24,
    telegraphMs: 0,
    cooldownMs: 7000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    dashDistance: 170,
    durationMs: 350,
    effects: [],
    visual: 'pole-vault',
  },
  'raven-call': {
    id: 'raven-call',
    name: 'Raven Call',
    description: 'Ravens strike an area for {durationS}s and mark enemies inside. Marked enemies take +{markPct}% damage from all sources.',
    emoji: '🪶',
    weapon: 'raven-glaive',
    unlockRank: 2,
    shape: 'circle', // zone at the aim point, at most `range` away
    range: 180,
    radius: 85,
    telegraphMs: 0,
    cooldownMs: 10000,
    lockMs: 300,
    knockback: 0,
    stagger: 3,
    durationMs: 4000,
    tickMs: 500,
    markMs: 1500,
    markBonus: 0.25,
    effects: [{ kind: 'damage', amount: 5, target: 'enemy' }], // per tick
    visual: 'raven-call',
  },
  'fortunes-roll': {
    id: 'fortunes-roll',
    name: "Fortune's Roll",
    description: 'Rolls a die: your next {charges} swings deal {fortuneMin}x to {fortuneMax}x damage based on the result.',
    emoji: '🎲',
    weapon: 'raven-glaive',
    unlockRank: 4,
    shape: 'self', // rolls 1-6; next `charges` glaive hits x COMBAT_TUNING.glaive.fortuneMults[face - 1]
    range: 0,
    radius: 30,
    telegraphMs: 0,
    cooldownMs: 12000,
    lockMs: 250,
    knockback: 0,
    stagger: 0,
    charges: 3,
    effects: [],
    visual: 'fortunes-roll',
  },
  // --- Cindermaw ---
  'battering-charge': {
    id: 'battering-charge',
    name: 'Battering Charge',
    description: 'Charge forward, plowing enemies ahead and dealing {damage} damage.',
    emoji: '🐺',
    weapon: 'cindermaw',
    unlockRank: 0,
    shape: 'line', // hits along the charge path (radius = length, width = half-width)
    range: 0,
    radius: 95,
    width: 26,
    telegraphMs: 0,
    cooldownMs: 8000,
    lockMs: 420,
    knockback: 130,
    stagger: 30,
    dashDistance: 95,
    wallStaggerMult: 2.5,
    effects: [{ kind: 'damage', amount: 24, target: 'enemy' }],
    visual: 'battering-charge',
  },
  'stoke-the-furnace': {
    id: 'stoke-the-furnace',
    name: 'Stoke the Furnace',
    description: 'Gain maximum heat and take less damage for {durationS} seconds.',
    emoji: '🔥',
    weapon: 'cindermaw',
    unlockRank: 2,
    shape: 'self', // no hit; Heat -> max, brace for durationMs
    range: 0,
    radius: 30,
    telegraphMs: 0,
    cooldownMs: 10000,
    lockMs: 300,
    knockback: 0,
    stagger: 0,
    durationMs: 3000,
    effects: [],
    visual: 'stoke-the-furnace',
  },
  'crater-of-doom': {
    id: 'crater-of-doom',
    name: 'Crater of Doom',
    description: 'Leaps towards your target and creates a crater that deals {burnDamage} every {tickS}s and slows enemies by {slowAmount}%.',
    emoji: '🌋',
    weapon: 'cindermaw',
    unlockRank: 4,
    shape: 'circle', // impact at the landing point, then a burning pit for durationMs
    range: 0,
    radius: 95,
    telegraphMs: 0,
    cooldownMs: 14000,
    lockMs: 500,
    knockback: 70,
    stagger: 70,
    dashDistance: 150,
    durationMs: 4000,
    tickMs: 1000,
    slowAmount: 0.4,
    burnDamage: 5,
    effects: [{ kind: 'damage', amount: 44, target: 'enemy' }],
    visual: 'crater-of-doom',
  },
};

/** The 3 ability options of a weapon, in unlock-rank order. */
export function getWeaponAbilityOptions(stance: StanceId): WeaponAbilityDef[] {
  return Object.values(WEAPON_ABILITIES)
    .filter((a) => a.weapon === stance)
    .sort((a, b) => a.unlockRank - b.unlockRank);
}

export function isAbilityUnlocked(
  ability: WeaponAbilityDef,
  masteryXp: Partial<Record<StanceId, number>>
): boolean {
  return getMasteryRank(masteryXp[ability.weapon] ?? 0) >= ability.unlockRank;
}

/** An unlocked ability of this weapon sits in neither slot, so an empty slot can take it (#203). */
export function hasFreeAbility(
  stance: StanceId,
  slots: readonly (string | null)[],
  masteryXp: Partial<Record<StanceId, number>>
): boolean {
  return getWeaponAbilityOptions(stance).some((a) => isAbilityUnlocked(a, masteryXp) && !slots.includes(a.id));
}

/** Returns an error message, or null when the build is valid. Server and client share this. */
export function validateCombatBuild(
  build: CombatBuild,
  masteryXp: Partial<Record<StanceId, number>>
): string | null {
  const [a, b] = build.weapons;
  if (!STANCE_IDS.includes(a) || !STANCE_IDS.includes(b)) return 'Unknown weapon';
  if (a === b) return 'Pick 2 different weapons';
  for (const stance of STANCE_IDS) {
    const slots = build.abilities[stance];
    if (!slots) return 'Unknown ability';
    if (slots[0] !== null && slots[0] === slots[1]) return 'Ability already equipped';
    for (const id of slots) {
      if (id === null) continue;
      const def = WEAPON_ABILITIES[id];
      if (!def) return 'Unknown ability';
      if (def.weapon !== stance) return 'Ability belongs to another weapon';
      if (!isAbilityUnlocked(def, masteryXp)) return 'Ability locked';
    }
  }
  return null;
}

/** Phase-Driven Enemy & Boss Data Definitions (Zero Per-Boss Engine Code!) */
export interface BossPhaseDef {
  hpPercentThreshold: number; // phase activates when hpPct <= threshold
  pattern: readonly string[]; // ordered AbilityDef ids
  aggroSpeedMult?: number;
  /** Dungeon runs (#160): ENCOUNTERS id spawned (from the zone roster) when this phase starts */
  addWave?: string;
  /** Dungeon runs: no damage until this phase's adds are dead; while shielded, boss-rally fires every bossAddTimerMs */
  shieldUntilAddsDead?: boolean;
  /** Dungeon runs: room telegraph dropped under a random player every bossHazardIntervalMs in this phase */
  hazardAbilityId?: string;
  /** Dungeon runs (#220): on entering this phase the boss runs one Surge (timed dodge phase) */
  surge?: boolean;
}

/** Combat role the dungeon encounter director mixes waves from (#124). */
export const ENEMY_ARCHETYPES = ['swarmer', 'bruiser', 'ranged', 'disruptor', 'elite'] as const;
export type EnemyArchetype = (typeof ENEMY_ARCHETYPES)[number];

export interface EnemyDef {
  id: string;
  name: string;
  emoji: string;
  kind: 'critter' | 'miniboss' | 'boss';
  archetype: EnemyArchetype;
  maxHp: number;
  radius: number;
  moveSpeed: number;
  aggroRange: number;
  leashRange: number;
  rewardSunbeams: number;
  masteryXp: number;
  respawnMs: number;
  color: string;
  phases: readonly BossPhaseDef[];
  /** Elite rooms (#222): affixes this enemy may roll, hand-picked per archetype */
  affixes?: readonly AffixId[];
}

export const ENEMY_DEFS: Record<string, EnemyDef> = {
  'grove-wisp': {
    id: 'grove-wisp',
    name: 'Grove Wisp',
    emoji: '✨',
    kind: 'critter',
    archetype: 'swarmer',
    maxHp: 180,
    radius: 17,
    moveSpeed: 72,
    aggroRange: 230,
    leashRange: 340,
    rewardSunbeams: 6,
    masteryXp: 15,
    respawnMs: 12_000,
    color: '#38bdf8',
    phases: [{ hpPercentThreshold: 1, pattern: ['wisp-bolt'] }],
  },
  'moss-bramble': {
    id: 'moss-bramble',
    name: 'Moss Bramble',
    emoji: '🌿',
    kind: 'critter',
    archetype: 'bruiser',
    maxHp: 220,
    radius: 19,
    moveSpeed: 84,
    aggroRange: 220,
    leashRange: 340,
    rewardSunbeams: 8,
    masteryXp: 18,
    respawnMs: 14_000,
    color: '#4ade80',
    phases: [{ hpPercentThreshold: 1, pattern: ['bramble-slam'] }],
  },
  'lantern-stag': {
    id: 'lantern-stag',
    name: 'Lantern Stag',
    emoji: '🦌',
    kind: 'miniboss',
    archetype: 'elite',
    maxHp: 750,
    radius: 26,
    moveSpeed: 92,
    aggroRange: 270,
    leashRange: 420,
    rewardSunbeams: 18,
    masteryXp: 45,
    respawnMs: 25_000,
    color: '#fbbf24',
    phases: [
      { hpPercentThreshold: 1, pattern: ['stag-antler-cone', 'bramble-slam'], aggroSpeedMult: 1.0 },
      {
        hpPercentThreshold: 0.55,
        pattern: ['stag-lantern-ring', 'stag-antler-cone'],
        aggroSpeedMult: 1.18,
      },
    ],
  },
  'crypt-shade': {
    id: 'crypt-shade',
    name: 'Crypt Shade',
    emoji: '👻',
    kind: 'critter',
    archetype: 'ranged',
    maxHp: 240,
    radius: 18,
    moveSpeed: 86,
    aggroRange: 280,
    leashRange: 440,
    rewardSunbeams: 8,
    masteryXp: 20,
    respawnMs: 0, // dungeon encounter mobs do not respawn
    color: '#818cf8',
    phases: [{ hpPercentThreshold: 1, pattern: ['crypt-beam'] }],
  },
  'crypt-skitter': {
    id: 'crypt-skitter',
    name: 'Bone Skitter',
    emoji: '🦴',
    kind: 'critter',
    archetype: 'swarmer',
    maxHp: 180,
    radius: 14,
    moveSpeed: 112,
    aggroRange: 300,
    leashRange: 460,
    rewardSunbeams: 4,
    masteryXp: 10,
    respawnMs: 0,
    color: '#e7e5e4',
    phases: [{ hpPercentThreshold: 1, pattern: ['skitter-nip'] }],
  },
  'crypt-brute': {
    id: 'crypt-brute',
    name: 'Grave Brute',
    emoji: '🪨',
    kind: 'critter',
    archetype: 'bruiser',
    maxHp: 245,
    radius: 23,
    moveSpeed: 64,
    aggroRange: 260,
    leashRange: 440,
    rewardSunbeams: 10,
    masteryXp: 24,
    respawnMs: 0,
    color: '#78716c',
    phases: [{ hpPercentThreshold: 1, pattern: ['brute-cleave'] }],
  },
  'crypt-hexer': {
    id: 'crypt-hexer',
    name: 'Hex Lantern',
    emoji: '🔮',
    kind: 'critter',
    archetype: 'disruptor',
    maxHp: 210,
    radius: 17,
    moveSpeed: 70,
    aggroRange: 300,
    leashRange: 460,
    rewardSunbeams: 8,
    masteryXp: 20,
    respawnMs: 0,
    color: '#c084fc',
    phases: [{ hpPercentThreshold: 1, pattern: ['hexer-ring'] }],
  },
  'crypt-knight': {
    id: 'crypt-knight',
    name: 'Drowned Knight',
    emoji: '🛡️',
    kind: 'miniboss',
    archetype: 'elite',
    maxHp: 820,
    radius: 25,
    moveSpeed: 84,
    aggroRange: 320,
    leashRange: 480,
    rewardSunbeams: 18,
    masteryXp: 45,
    respawnMs: 0,
    color: '#2dd4bf',
    affixes: ['molten', 'mortar', 'berserk', 'volatile', 'splitter', 'jailer', 'overcharged'],
    phases: [
      { hpPercentThreshold: 1, pattern: ['knight-combo', 'brute-cleave', 'crypt-beam'], aggroSpeedMult: 1.0 },
      { hpPercentThreshold: 0.5, pattern: ['hexer-ring', 'knight-combo', 'brute-cleave'], aggroSpeedMult: 1.15, addWave: 'elite-adds' },
    ],
  },
  // Priority-target room event (#158): fast, summons adds while alive; killing it clears the room
  'lantern-thief': {
    id: 'lantern-thief',
    name: 'Lantern Thief',
    emoji: '🏮',
    kind: 'miniboss',
    archetype: 'elite',
    maxHp: 780,
    radius: 18,
    moveSpeed: 150,
    aggroRange: 420,
    leashRange: 620,
    rewardSunbeams: 10,
    masteryXp: 30,
    respawnMs: 0,
    color: '#f59e0b',
    phases: [{ hpPercentThreshold: 1, pattern: ['mote-flare', 'skitter-nip'] }],
  },
  'star-mote': {
    id: 'star-mote',
    name: 'Star Mote',
    emoji: '✴️',
    kind: 'critter',
    archetype: 'swarmer',
    maxHp: 190,
    radius: 14,
    moveSpeed: 116,
    aggroRange: 300,
    leashRange: 460,
    rewardSunbeams: 4,
    masteryXp: 10,
    respawnMs: 0,
    color: '#fde047',
    phases: [{ hpPercentThreshold: 1, pattern: ['mote-flare'] }],
  },
  'eclipse-sentinel': {
    id: 'eclipse-sentinel',
    name: 'Eclipse Sentinel',
    emoji: '🌘',
    kind: 'miniboss',
    archetype: 'elite',
    maxHp: 820,
    radius: 25,
    moveSpeed: 86,
    aggroRange: 320,
    leashRange: 480,
    rewardSunbeams: 20,
    masteryXp: 48,
    respawnMs: 0,
    color: '#c084fc',
    affixes: ['hasted', 'berserk', 'molten', 'mortar', 'volatile', 'splitter', 'jailer', 'overcharged'],
    phases: [
      { hpPercentThreshold: 1, pattern: ['brute-cleave', 'eclipse-cross-beam'], aggroSpeedMult: 1.0 },
      { hpPercentThreshold: 0.5, pattern: ['hexer-ring', 'sentinel-exaflare', 'eclipse-cross-beam'], aggroSpeedMult: 1.15, addWave: 'elite-adds' },
    ],
  },
  'crypt-warden': {
    id: 'crypt-warden',
    name: 'Lantern Warden',
    emoji: '🗿',
    kind: 'boss',
    archetype: 'elite',
    maxHp: 1500,
    radius: 28,
    moveSpeed: 88,
    aggroRange: 380,
    leashRange: 520,
    rewardSunbeams: 30,
    masteryXp: 80,
    respawnMs: 0,
    color: '#38bdf8',
    phases: [
      { hpPercentThreshold: 1, pattern: ['boss-crush', 'crypt-sweep', 'warden-toll', 'crypt-beam'], aggroSpeedMult: 1.0 },
      {
        hpPercentThreshold: 0.65,
        pattern: ['stag-lantern-ring', 'crypt-sweep'],
        aggroSpeedMult: 1.14,
        addWave: 'boss-adds-1',
        shieldUntilAddsDead: true,
      },
      {
        hpPercentThreshold: 0.3,
        pattern: ['boss-crush', 'boss-shove', 'stag-lantern-ring', 'warden-toll', 'crypt-sweep'],
        aggroSpeedMult: 1.25,
        surge: true,
        hazardAbilityId: 'rune-pulse',
      },
    ],
  },
  'eclipse-archon': {
    id: 'eclipse-archon',
    name: 'Eclipse Archon',
    emoji: '🌑',
    kind: 'boss',
    archetype: 'elite',
    maxHp: 1650,
    radius: 30,
    moveSpeed: 96,
    aggroRange: 420,
    leashRange: 560,
    rewardSunbeams: 45,
    masteryXp: 120,
    respawnMs: 0,
    color: '#c084fc',
    phases: [
      {
        hpPercentThreshold: 1,
        pattern: ['boss-crush', 'eclipse-cross-beam', 'archon-umbra', 'crypt-sweep'],
        aggroSpeedMult: 1.05,
      },
      {
        hpPercentThreshold: 0.65,
        pattern: ['eclipse-nova-ring', 'eclipse-cross-beam'],
        aggroSpeedMult: 1.18,
        addWave: 'boss-adds-1',
        shieldUntilAddsDead: true,
      },
      {
        hpPercentThreshold: 0.3,
        pattern: ['boss-crush', 'boss-shove', 'archon-umbra', 'eclipse-cross-beam'],
        aggroSpeedMult: 1.32,
        surge: true,
        hazardAbilityId: 'rune-pulse',
      },
    ],
  },
};

/** Overworld mob posts live in the room maps (`mob-spawn` objects, #267). */
export interface RoomEnemySpawnDef {
  spawnId: string;
  enemyId: string;
  x: number;
  y: number;
}


/** Pure Geometry Hit Check shared across all 6 AbilityShapes (server + unit tests) */
export function isPointInAbilityShape(
  ability: Pick<AbilityDef, 'shape' | 'range' | 'radius' | 'innerRadius' | 'width'>,
  originX: number,
  originY: number,
  aimAngleRad: number,
  targetX: number,
  targetY: number,
  targetRadius = 0
): boolean {
  const centerX =
    ability.range > 0 ? originX + Math.cos(aimAngleRad) * ability.range : originX;
  const centerY =
    ability.range > 0 ? originY + Math.sin(aimAngleRad) * ability.range : originY;

  const dx = targetX - centerX;
  const dy = targetY - centerY;
  const dist = Math.hypot(dx, dy);

  switch (ability.shape) {
    case 'self':
      return dist <= ability.radius + targetRadius;
    case 'circle':
      return dist <= ability.radius + targetRadius;
    case 'ring': {
      const inner = ability.innerRadius ?? ability.radius * 0.45;
      return dist <= ability.radius + targetRadius && dist >= Math.max(0, inner - targetRadius);
    }
    case 'arc':
    case 'cone': {
      if (dist > ability.radius + targetRadius) return false;
      if (dist <= targetRadius + 4) return true;
      const angleToTarget = Math.atan2(dy, dx);
      let diff = angleToTarget - aimAngleRad;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const halfAngleRad = ((ability.width ?? 50) * Math.PI) / 180;
      return Math.abs(diff) <= halfAngleRad;
    }
    case 'line': {
      const dirX = Math.cos(aimAngleRad);
      const dirY = Math.sin(aimAngleRad);
      const proj = dx * dirX + dy * dirY;
      if (proj < -targetRadius || proj > ability.radius + targetRadius) return false;
      const perp = Math.abs(dx * -dirY + dy * dirX);
      return perp <= (ability.width ?? 24) + targetRadius;
    }
  }
}

/** Live Authoritative Combat Snapshots (broadcast only inside combatEnabled rooms) */
export interface CombatPlayerState {
  connectionId: string;
  hp: number;
  maxHp: number;
  shield: number;
  shieldHp: number;
  shieldMaxHp: number;
  shieldActive: boolean;
  shieldBrokenUntil: number;
  shieldRaisedAt: number;
  aimAngleRad: number;
  comboStep: 0 | 1 | 2 | 3;
  comboExpiresAt: number;
  actionLockUntil: number;
  chargingSince: number | null;
  chargeReadyAt: number | null;
  ammo: number;
  maxAmmo: number;
  reloadingUntil: number;
  stance: StanceId;
  loadout: CombatGearIds; // own build comes via combat_progress, not the 20Hz snapshot
  fainted: boolean;
  faintRecoverAt: number;
  /** Dungeon revive channel (#129): the downed ally this player is reviving, and when it started. */
  reviveTargetId: string | null;
  reviveStartedAt: number;
  /** Run buff stacks (#128); absent outside runs. */
  runBuffs?: Partial<Record<RunBuffId, number>>;
  parryUntil: number;
  hasteUntil: number;
  snareUntil: number;
  /** Jailer root (#222): no movement until this time */
  rootUntil?: number;
  dodgeIframeUntil: number;
  /** Immune to enemy hits until this server time (revive #258, Second Wind) */
  invulnUntil?: number;
  dodgeReadyAt: number;
  /** Q/E cooldown end times for the ACTIVE weapon's slots (each weapon keeps its own) */
  abilityCooldownEndsAt: [number, number];
  /** Ember Axe Steadfast (less damage taken) until this time; ends early if the swing is cancelled */
  steadfastUntil: number;
  /** War Cry: taunting and taking less damage until this time */
  warCryUntil: number;
  /** Bloodthirst: healing axe hits left */
  bloodthirstHits: number;
  /** Fortune's Roll: boosted glaive hits left, and the rolled face 1-6 (0 = never rolled; stale once hits are 0) */
  fortuneHits: number;
  fortuneFace: number;
  /** Cindermaw Furnace Maw Heat 0..COMBAT_TUNING.hammer.heatMax (already 0 once it has cooled) */
  heat: number;
  /** Time the current or last melee combo hit lands (after its windup); 0 before the first swing */
  strikeAt: number;
  /** Server timestamp when this player last dealt or took combat damage; 0 if never */
  lastCombatAt: number;
}

/** Enemy AI state (#330). alerted/search are reserved for #332/#333. */
export type EnemyAiState = 'idle' | 'alerted' | 'chase' | 'search' | 'return';

export interface CombatEnemyState {
  id: string;
  aiState: EnemyAiState;
  /** Server time the enemy entered aiState */
  stateAt: number;
  /** Fog of war (#317): shown through fog until this server time (wind-up reveal) */
  revealUntil?: number;
  enemyId: string;
  name: string;
  emoji: string;
  kind: 'critter' | 'miniboss' | 'boss';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  color: string;
  phaseIndex: number;
  stunUntil: number;
  /** Accumulated stagger as a 0..1 fill fraction */
  poise: number;
  staggerImmuneUntil: number;
  snareUntil: number;
  /** Hunter's Mark: takes extra damage from everyone until this time */
  markedUntil: number;
  /** Exposed (#219): connection id -> time; that player deals bonus damage until then */
  exposed?: Record<string, number>;
  /** Surge (#220): immune, centred, casting beats; the client drains a charge bar over this window */
  surge?: { startedAt: number; endsAt: number };
  /** Elite affixes (#222) */
  affixes?: AffixId[];
  /** Stagger check (#221): cast window and the party's poise toward breaking it (0..1) */
  castCheck?: { startedAt: number; endsAt: number; progress: number };
  /** Frost Staff Chill as a 0..1 fill fraction (decayed) */
  chill: number;
  /** Frozen (stunned) until this time; bosses are slowed via snareUntil instead */
  frozenUntil: number;
  /** Chill does not build until this time */
  freezeImmuneUntil: number;
  /** War Cry: forced to target this player connection until tauntUntil */
  tauntedBy: string | null;
  tauntUntil: number;
  lastHitAt: number;
  knockbackAngle: number;
  alive: boolean;
  respawnAt: number;
  taggedCount: number;
  /** Phase adds still alive: damage is blocked (#160) */
  shielded?: boolean;
}

export interface CombatProjectileState {
  id: string;
  ownerId: string;
  ownerIsEnemy: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  charged: boolean;
  piercing: boolean;
  /** 'frost-bolt' | 'blizzard-orb' for Frost Staff shots; absent for blaster/enemy shots */
  visual?: string;
  spawnedAt: number;
  expiresAt: number;
}

export interface CombatBombState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  charged: boolean;
  color: string;
  plantedAt: number;
  detonatesAt: number;
  /** Sticky Bomb: enemy id the bomb follows */
  attachedTo?: string;
}

/** Ground zone from a weapon ability (Healing Mist, Gravity Well, Glacial Path, Raven Call) */
export interface CombatZoneState {
  id: string;
  ownerId: string;
  /** 'hazard-pool' is a room hazard (#157): it hurts and slows players, never enemies */
  abilityId: 'healing-mist' | 'gravity-well' | 'glacial-path' | 'raven-call' | 'crater-of-doom' | 'hazard-pool';
  x: number;
  y: number;
  radius: number;
  startedAt: number;
  endsAt: number;
}

export interface CombatPickupState {
  id: string;
  kind: 'heart' | 'crystal';
  x: number;
  y: number;
  value: number;
  spawnedAt: number;
  expiresAt: number;
}

/** Caster id prefix for telegraphs the room fires (#157); they resolve without a live caster. */
export const ENV_CASTER_PREFIX = 'env:';

export interface ActiveTelegraphState {
  id: string;
  abilityId: string;
  casterId: string;
  casterIsEnemy: boolean;
  shape: AbilityShape;
  originX: number;
  originY: number;
  aimAngleRad: number;
  range: number;
  radius: number;
  innerRadius?: number;
  width?: number;
  startedAt: number;
  resolvesAt: number;
  visual: string;
  /** Enemy damage multiplier on resolve (boss-rally: surviving adds) */
  damageMult?: number;
  /** 1-based group order inside a telegraph sequence (#218): steps that start together share it */
  step?: number;
  /** Surge beat (#220): boss id; hits deal a share of max HP and void that player's reward */
  surgeOf?: string;
}

export interface CombatVfxEvent {
  id: string;
  kind:
  | 'damage'
  | 'heal'
  | 'shield'
  | 'shield_block'
  | 'shield_break'
  | 'shield_bump'
  | 'charge_ready'
  | 'explosion'
  | 'pickup'
  | 'knockback'
  | 'parry'
  | 'dodge'
  | 'revive'
  | 'stagger'
  | 'freeze'
  | 'cast';
  x: number;
  y: number;
  value?: number;
  label?: string;
  visual?: string;
  aimAngleRad?: number;
  radius?: number;
  color?: string;
  comboStep?: 1 | 2 | 3;
  isCrit?: boolean;
  casterId?: string;
  targetId?: string;
  dx?: number;
  dy?: number;
  castNonce?: string;
  /** Raven Glaive damage VFX: blade = outer band (full damage), haft = inner band / butt-end (weak hit, big push) */
  zone?: 'blade' | 'haft';
  timestamp: number;
}

export interface CombatSnapshotState {
  roomId: string;
  serverNow: number;
  players: CombatPlayerState[];
  enemies: CombatEnemyState[];
  telegraphs: ActiveTelegraphState[];
  projectiles: CombatProjectileState[];
  bombs: CombatBombState[];
  zones: CombatZoneState[];
  pickups: CombatPickupState[];
  /** Decor placement IDs broken in this room/instance (1-HP destructible clutter). */
  brokenDecorIds?: string[];
}

/** Data-Driven Difficulty Modifier Table (Normal vs Starlit Hard Mode) */
export type DifficultyId = 'normal' | 'starlit-hard';
export const DIFFICULTY_IDS = ['normal', 'starlit-hard'] as const;

export interface DifficultyModifierDef {
  id: DifficultyId;
  label: string;
  badge: string;
  hpScale: number;
  damageScale: number;
  telegraphSpeedScale: number; // < 1.0 = faster, tighter telegraphs
  bonusPatterns: readonly string[];
  rewardSunbeamsMult: number;
}

export const DIFFICULTY_MODIFIERS: Record<DifficultyId, DifficultyModifierDef> = {
  normal: {
    id: 'normal',
    label: 'Normal',
    badge: 'Tier 2',
    hpScale: 1.0,
    damageScale: 1.0,
    telegraphSpeedScale: 1.0,
    bonusPatterns: [],
    rewardSunbeamsMult: 1.0,
  },
  'starlit-hard': {
    id: 'starlit-hard',
    label: 'Starlit Hard Mode',
    badge: 'Tier 3 ★',
    hpScale: 1.45,
    damageScale: 1.25,
    telegraphSpeedScale: 0.8,
    bonusPatterns: ['eclipse-nova-ring', 'eclipse-cross-beam'],
    rewardSunbeamsMult: 1.6,
  },
};

/** Data-Driven Instanced Dungeon Registry (Tier 2 Sunken Crypt & Tier 3 Eclipse Sanctum) */
export type DungeonId = 'sunken-crypt' | 'eclipse-sanctum';
export const DUNGEON_IDS = ['sunken-crypt', 'eclipse-sanctum'] as const;

export interface DungeonDef {
  id: DungeonId;
  name: string;
  tierLabel: string;
  accentColor: string;
  maxPlayers: number;
  defaultDifficulty: DifficultyId;
  /** Where the boss room's boss stands (#124 runs). */
  bossSpawn: RoomEnemySpawnDef;
  clearSunbeams: number;
  rewardGearIds: readonly string[];
  rewardItemId?: string;
  rewardTitle: string;
}

export const DUNGEON_DEFS: Record<DungeonId, DungeonDef> = {
  'sunken-crypt': {
    id: 'sunken-crypt',
    name: 'Sunken Lantern Crypt',
    tierLabel: 'Tier 2 · 1–4p',
    accentColor: '#38bdf8',
    maxPlayers: 4,
    defaultDifficulty: 'normal',
    bossSpawn: { spawnId: 'crypt-warden-boss', enemyId: 'crypt-warden', x: 600, y: 545 },
    clearSunbeams: 45,
    rewardGearIds: ['crypt-cloak'],
    rewardTitle: 'Crypt Delver',
  },
  'eclipse-sanctum': {
    id: 'eclipse-sanctum',
    name: 'Eclipse Sanctum',
    tierLabel: 'Tier 3 · Starlit Hard',
    accentColor: '#c084fc',
    maxPlayers: 4,
    defaultDifficulty: 'starlit-hard',
    bossSpawn: { spawnId: 'eclipse-archon-boss', enemyId: 'eclipse-archon', x: 600, y: 470 },
    clearSunbeams: 75,
    rewardGearIds: ['eclipse-cloak', 'starlit-blade'],
    rewardItemId: 'eclipse-trophy',
    rewardTitle: 'Eclipse Victor',
  },
};

/** PAUSED_GRACE joins in #123. */
/** PAUSED_GRACE: the instance is empty and kept alive for reconnects (#123). */
export type DungeonLifecycle = 'INTRO' | 'ACTIVE' | 'PAUSED_GRACE' | 'SUMMARY';
export type DungeonRoomState = 'LOCKED_COMBAT' | 'CLEARED';
/** One open exit door (#164): the node kind behind it and the players standing in it. */
export interface RunDoor {
  kind: RoomKind;
  count: number;
}
/** Static route-map node for the client (#164, #166). */
export interface RunMapNode {
  id: string;
  row: number;
  col: number;
  kind: RoomKind;
  next: readonly string[];
}

/** Wire view of a 6-room run (#124); server/dungeonRun.ts owns the full state. */
export interface DungeonRunState {
  instanceId: string;
  dungeonId: DungeonId;
  dungeonName: string;
  difficulty: DifficultyId;
  seed: string;
  lifecycle: DungeonLifecycle;
  introEndsAt: number | null;
  roomIndex: number;
  roomCount: number;
  roomKind: RoomKind;
  roomState: DungeonRoomState;
  activeElapsedMs: number;
  stageLabel: string;
  clearedAt: number | null;
  /** The exit gate is open only while ACTIVE and CLEARED. */
  arenaId: ArenaTemplateId;
  /** Shared revive pool (#129). */
  livesRemaining: number;
  /** Set once the run reaches SUMMARY. */
  outcome: RunOutcome | null;
  /** Scoreboard, filled at SUMMARY (#130). */
  summary: DungeonRunSummary | null;
  /** Shared Ember Shard pool (#128). */
  emberShards: number;
  /** Rest-room merchant offers, or the shrine's offers (#201); empty elsewhere. */
  merchantOffers: RunBuffId[];
  /** Shrine (#201): public ids of the players who already took a buff here. */
  shrineTakenIds: readonly string[];
  /** This room's event (#158), or null. */
  roomEvent: RoomEventId | null;
  /** Current route-map node (#163) and its lighting. */
  nodeId: string;
  /** Whole route map and the nodes walked, entry first (#164). */
  map: readonly RunMapNode[];
  pathNodeIds: readonly string[];
  /** Open doors once the room is cleared; doorNeed living players; plurality deadline (#164). */
  doors: readonly RunDoor[];
  doorNeed: number;
  doorVoteEndsAt: number | null;
  /** Deepways door mask (#379): bit i opens door slot i (DOOR_SIDES order); absent = 0 */
  doorMask?: number;
  /** Deepways element (#387): enemy aura and light tint; absent in route runs */
  element?: ElementId;
  lightingPreset: LightingPreset;
  /** This room's twist mutator (#161), or null. */
  mutator: TwistMutatorId | null;
  /** Cracked Wall hits left in this room; 0 = broken or none (#162). */
  wallHitsLeft: number;
  /** Running event countdown (Survive, held Plates): when it ends (server clock); null otherwise. */
  eventEndsAt: number | null;
  /** Paused countdown (Plates not held): ms left; null otherwise (#159). */
  eventRemainingMs: number | null;
  /** Objective counter (Plates held/needed, Braziers lit/total); null for events without one. */
  eventProgress: { done: number; need: number } | null;
  /** Plates and braziers in the room (#159); empty for other events. */
  eventMarkers: RoomEventMarker[];
  /** Braziers: when the order flash cycle (re)started (server clock); null otherwise. */
  eventCycleAt: number | null;
  /** Deepways Wisp Circles in this room (#384); absent outside Deepways */
  circles?: WispCircleView[];
  /** Deepways chests in this room (#385) */
  chests?: DeepwaysChestView[];
}

/** A Deepways chest as players see it (#385); a trapped chest shows only once it arms. `idol` = the Lantern Idol's chest. */
export interface DeepwaysChestView {
  x: number;
  y: number;
  kind: 'chest' | 'idol';
  state: 'closed' | 'arming' | 'open';
  /** Idol chest (#386): when the run-complete beat started (server clock) */
  beatAt?: number;
}

/** One player's Deepways loot this run (#385); `pocketFull` = items that did not fit */
export interface DeepwaysLoot {
  sunbeams: number;
  items: string[];
  keywords: string[];
  pocketFull: number;
}

/** A Wisp Circle as players see it (#384); what it holds stays on the server until it opens. */
export interface WispCircleView {
  x: number;
  y: number;
  r: number;
  state: 'idle' | 'glow' | 'open';
}

/** A floor plate or brazier placed by a room event (#159). `order` is the brazier's place in the sequence. */
export interface RoomEventMarker {
  kind: 'plate' | 'brazier';
  x: number;
  y: number;
  r: number;
  lit: boolean;
  order: number;
}

export interface DungeonRunSummaryPlayer {
  name: string;
  award: AwardCardId | null;
  damageDealt: number;
  kills: number;
  poiseBreaks: number;
  revives: number;
  deaths: number;
  /** Deepways loot (#385); absent in route runs */
  loot?: DeepwaysLoot;
}

export interface DungeonRunSummary {
  /** Null on a defeat: no rank, no S eligibility. */
  rank: RunRank | null;
  score: number;
  players: DungeonRunSummaryPlayer[];
}

export type RunOutcome = 'VICTORY' | 'DEFEAT';

export interface CombatProgressionState {
  loadout: CombatLoadout;
  unlockedGearIds: string[];
  titles: string[];
  activeTitle: string | null;
  masteryXp: Record<StanceId, number>;
  clears: Record<string, number>;
  /** Owned Deepways keyword ids (#388), catalogue order */
  keywords: string[];
}

export const MASTERY_XP_PER_RANK = 100;

export function getMasteryRank(xp: number): number {
  return Math.max(1, Math.floor(Math.max(0, xp) / MASTERY_XP_PER_RANK) + 1);
}

export function getMasteryProgress(xp: number): {
  rank: number;
  currentXp: number;
  nextRankXp: number;
  pct: number;
} {
  const safe = Math.max(0, Math.floor(xp));
  const rank = getMasteryRank(safe);
  const currentXp = safe % MASTERY_XP_PER_RANK;
  return {
    rank,
    currentXp,
    nextRankXp: MASTERY_XP_PER_RANK,
    pct: Math.round((currentXp / MASTERY_XP_PER_RANK) * 100),
  };
}
