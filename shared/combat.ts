import type { RoomId } from './world.js';

/** 6 Atomic EffectDef Primitives — all player skills, buffs & boss attacks compose strictly from these */
export type EffectKind = 'damage' | 'heal' | 'shield' | 'haste' | 'snare' | 'parry_window';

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
  telegraphMs: number; // 0 for instant player hits; 800..1500ms painted canvas telegraphs for enemies
  cooldownMs: number;
  effects: readonly EffectDef[];
  visual: string;
}

export type StanceId = 'lantern-blade' | 'starbow' | 'hearth-mender';

export const STANCE_IDS = ['lantern-blade', 'starbow', 'hearth-mender'] as const;

export interface StanceDef {
  id: StanceId;
  name: string;
  shortName: string;
  emoji: string;
  accentColor: string;
  abilityIds: readonly [string, string, string, string];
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

export interface CombatLoadout {
  weaponId: string;
  charmId: string;
  cloakId: string;
}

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
    name: 'Hearth Staff',
    emoji: '🏮',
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

export const DEFAULT_COMBAT_LOADOUT: CombatLoadout = {
  weaponId: 'lantern-blade-starter',
  charmId: 'sunbeam-charm-gear',
  cloakId: 'traveler-cloak',
};

export function computeCombatStats(loadout: CombatLoadout): CombatStats {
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

export function getLoadoutStance(loadout: CombatLoadout): StanceId {
  const w = getCombatGearDef(loadout.weaponId);
  return w?.stance ?? 'lantern-blade';
}

export const DODGE_COOLDOWN_MS = 1800;
export const DODGE_IFRAME_MS = 450;
export const DODGE_DISTANCE = 92;
export const CHEER_REVIVE_RANGE = 96;
export const FAINT_AUTO_RECOVER_MS = 8500;
export const PARRY_STUN_MS = 2200;

/** Spiral Knights Action Combat Archetypes & Feel Constants */
export type WeaponArchetype = 'sword' | 'blaster' | 'bomb';

export function getWeaponArchetype(stance: StanceId): WeaponArchetype {
  if (stance === 'starbow') return 'blaster';
  if (stance === 'hearth-mender') return 'bomb';
  return 'sword';
}

export interface SwordComboStepDef {
  step: 1 | 2 | 3;
  name: string;
  damage: number;
  radius: number;
  halfAngleDeg: number;
  lungeDistance: number;
  recoveryMs: number;
  knockback: number;
  flinch: boolean;
  visual: 'sword-c1' | 'sword-c2' | 'sword-c3';
  hitstopMs: number;
  shake: number;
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
    recoveryMs: 160,
    knockback: 24,
    flinch: false,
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
    recoveryMs: 180,
    knockback: 34,
    flinch: false,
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
    recoveryMs: 340,
    knockback: 92,
    flinch: true,
    visual: 'sword-c3',
    hitstopMs: 38,
    shake: 5.2,
  },
] as const;

export const SWORD_COMBO_WINDOW_MS = 780;
export const SWORD_CHARGE_TIME_MS = 850;
export const SWORD_CHARGE_DAMAGE = 68;
export const SWORD_CHARGE_RADIUS = 114;
export const SWORD_CHARGE_KNOCKBACK = 112;
export const SWORD_CHARGE_LUNGE = 38;

export const BLASTER_CONFIG = {
  clipSize: 3,
  shotCooldownMs: 220,
  reloadMs: 620,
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
  maxActive: 2,
  placeCooldownMs: 420,
  placeOffset: 26,
  fuseMs: 1050,
  radius: 118,
  damage: 44,
  allyHeal: 18,
  knockback: 96,
  chargeTimeMs: 850,
  chargeFuseMs: 1150,
  chargeRadius: 165,
  chargeDamage: 74,
  chargeAllyHeal: 42,
  chargeKnockback: 118,
  chargePullRadius: 195,
} as const;

export const SHIELD_CONFIG = {
  baseMaxHp: 60,
  spiritScale: 3,
  regenPerSec: 18,
  regenDelayMs: 1100,
  brokenDurationMs: 3000,
  perfectGuardWindowMs: 320,
  bumpRadius: 64,
  bumpKnockback: 86,
  bumpCooldownMs: 650,
  moveSpeedMult: 0.55,
} as const;

// Shield- and swap-cancel cut recovery down to this floor, never to 0 (blocks attack/cancel spam loops)
export const CANCEL_LOCK_FLOOR_MS = 180;
// Perfect guard only arms if the shield was lowered at least this long ago (blocks toggle-spam parry)
export const PERFECT_GUARD_REARM_MS = 400;
export const WEAPON_SWAP_COOLDOWN_MS = 150; // blocks swap spam (DB writes); exploit itself is covered by CANCEL_LOCK_FLOOR_MS

export const CHARGE_HOLD_THRESHOLD_MS = 220;
export const CHARGE_MOVE_SPEED_MULT = 0.48;
export const SWING_MOVE_SPEED_MULT = 0.28;
export const HEART_PICKUP_HEAL = 26;
export const PICKUP_MAGNET_RADIUS = 76;
export const PICKUP_COLLECT_RADIUS = 30;
export const PICKUP_LIFETIME_MS = 16_000;

export function getWeaponChargeTimeMs(stance: StanceId, haste: number): number {
  const base =
    stance === 'starbow'
      ? BLASTER_CONFIG.chargeTimeMs
      : stance === 'hearth-mender'
        ? BOMB_CONFIG.chargeTimeMs
        : SWORD_CHARGE_TIME_MS;
  return Math.max(420, Math.round(base / (1 + Math.max(0, haste) * 0.012)));
}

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
    telegraphMs: 950,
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
    telegraphMs: 1050,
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
    telegraphMs: 1100,
    cooldownMs: 3400,
    effects: [{ kind: 'damage', amount: 26, target: 'enemy' }],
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
    telegraphMs: 1250,
    cooldownMs: 4200,
    effects: [{ kind: 'damage', amount: 30, target: 'enemy' }],
    visual: 'enemy-ring',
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
    telegraphMs: 1050,
    cooldownMs: 3100,
    effects: [
      { kind: 'damage', amount: 28, target: 'enemy' },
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
    telegraphMs: 1000,
    cooldownMs: 3300,
    effects: [{ kind: 'damage', amount: 26, target: 'enemy' }],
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
    telegraphMs: 1150,
    cooldownMs: 3500,
    effects: [{ kind: 'damage', amount: 34, target: 'enemy' }],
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
    telegraphMs: 950,
    cooldownMs: 2900,
    effects: [
      { kind: 'damage', amount: 32, target: 'enemy' },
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
    abilityIds: ['blade-slash', 'whirlwind-cleave', 'parry-ward', 'solar-crescent'],
  },
  starbow: {
    id: 'starbow',
    name: 'Starbow',
    shortName: 'Starbow',
    emoji: '🏹',
    accentColor: '#38bdf8',
    abilityIds: ['starlight-bolt', 'comet-beam', 'briar-snare', 'starfall-barrage'],
  },
  'hearth-mender': {
    id: 'hearth-mender',
    name: 'Hearth Mender',
    shortName: 'Mender',
    emoji: '🏮',
    accentColor: '#34d399',
    abilityIds: ['ember-wisps', 'warmth-pulse', 'breeze-haste', 'revival-lantern'],
  },
};

/** Phase-Driven Enemy & Boss Data Definitions (Zero Per-Boss Engine Code!) */
export interface BossPhaseDef {
  hpPercentThreshold: number; // phase activates when hpPct <= threshold
  pattern: readonly string[]; // ordered AbilityDef ids
  aggroSpeedMult?: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  emoji: string;
  kind: 'critter' | 'miniboss' | 'boss';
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
}

export const ENEMY_DEFS: Record<string, EnemyDef> = {
  'grove-wisp': {
    id: 'grove-wisp',
    name: 'Grove Wisp',
    emoji: '✨',
    kind: 'critter',
    maxHp: 90,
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
    maxHp: 120,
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
    maxHp: 340,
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
    maxHp: 135,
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
  'crypt-warden': {
    id: 'crypt-warden',
    name: 'Lantern Warden',
    emoji: '🗿',
    kind: 'boss',
    maxHp: 460,
    radius: 28,
    moveSpeed: 88,
    aggroRange: 380,
    leashRange: 520,
    rewardSunbeams: 30,
    masteryXp: 80,
    respawnMs: 0,
    color: '#38bdf8',
    phases: [
      { hpPercentThreshold: 1, pattern: ['crypt-sweep', 'crypt-beam'], aggroSpeedMult: 1.0 },
      {
        hpPercentThreshold: 0.65,
        pattern: ['stag-lantern-ring', 'crypt-sweep'],
        aggroSpeedMult: 1.14,
      },
      {
        hpPercentThreshold: 0.3,
        pattern: ['crypt-beam', 'stag-lantern-ring', 'crypt-sweep'],
        aggroSpeedMult: 1.25,
      },
    ],
  },
  'eclipse-archon': {
    id: 'eclipse-archon',
    name: 'Eclipse Archon',
    emoji: '🌑',
    kind: 'boss',
    maxHp: 560,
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
        pattern: ['eclipse-cross-beam', 'crypt-sweep'],
        aggroSpeedMult: 1.05,
      },
      {
        hpPercentThreshold: 0.65,
        pattern: ['eclipse-nova-ring', 'eclipse-cross-beam'],
        aggroSpeedMult: 1.18,
      },
      {
        hpPercentThreshold: 0.3,
        pattern: ['eclipse-nova-ring', 'eclipse-cross-beam', 'bramble-slam'],
        aggroSpeedMult: 1.32,
      },
    ],
  },
};

export interface RoomEnemySpawnDef {
  spawnId: string;
  enemyId: string;
  x: number;
  y: number;
}

export const ROOM_ENEMY_SPAWNS: Partial<Record<RoomId, readonly RoomEnemySpawnDef[]>> = {
  'lantern-grove': [
    { spawnId: 'grove-wisp-west', enemyId: 'grove-wisp', x: 310, y: 310 },
    { spawnId: 'grove-bramble-east', enemyId: 'moss-bramble', x: 870, y: 320 },
    { spawnId: 'grove-stag-boss', enemyId: 'lantern-stag', x: 600, y: 530 },
  ],
};

/** Pure Geometry Hit Check shared across all 6 AbilityShapes (server + unit tests) */
export function isPointInAbilityShape(
  ability: AbilityDef,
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
  loadout: CombatLoadout;
  fainted: boolean;
  faintRecoverAt: number;
  parryUntil: number;
  hasteUntil: number;
  snareUntil: number;
  dodgeIframeUntil: number;
  dodgeReadyAt: number;
  cooldownEndsAt: [number, number, number, number];
}

export interface CombatEnemyState {
  id: string;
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
  snareUntil: number;
  lastHitAt: number;
  knockbackAngle: number;
  alive: boolean;
  respawnAt: number;
  taggedCount: number;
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
  pickups: CombatPickupState[];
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

export interface DungeonSwitchDef {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface DungeonDef {
  id: DungeonId;
  name: string;
  tierLabel: string;
  accentColor: string;
  maxPlayers: number;
  defaultDifficulty: DifficultyId;
  encounterSpawns: readonly RoomEnemySpawnDef[];
  switches: readonly DungeonSwitchDef[];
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
    encounterSpawns: [
      { spawnId: 'crypt-shade-west', enemyId: 'crypt-shade', x: 370, y: 315 },
      { spawnId: 'crypt-shade-east', enemyId: 'crypt-shade', x: 830, y: 315 },
    ],
    switches: [
      { id: 'crypt-switch-west', label: 'West Rune', x: 360, y: 420 },
      { id: 'crypt-switch-east', label: 'East Rune', x: 840, y: 420 },
    ],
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
    encounterSpawns: [], // direct boss gauntlet!
    switches: [],
    bossSpawn: { spawnId: 'eclipse-archon-boss', enemyId: 'eclipse-archon', x: 600, y: 470 },
    clearSunbeams: 75,
    rewardGearIds: ['eclipse-cloak', 'starlit-blade'],
    rewardItemId: 'eclipse-trophy',
    rewardTitle: 'Eclipse Victor',
  },
};

export type DungeonStageKind = 'encounter' | 'puzzle' | 'boss' | 'cleared';

export interface DungeonRunState {
  instanceId: string;
  dungeonId: DungeonId;
  dungeonName: string;
  difficulty: DifficultyId;
  stage: DungeonStageKind;
  stageLabel: string;
  switchesActivated: string[];
  totalSwitches: number;
  clearedAt: number | null;
}

export interface CombatProgressionState {
  loadout: CombatLoadout;
  unlockedGearIds: string[];
  titles: string[];
  activeTitle: string | null;
  masteryXp: Record<StanceId, number>;
  clears: Record<string, number>;
}

export function getMasteryRank(xp: number): number {
  return Math.max(1, Math.floor(Math.max(0, xp) / 100) + 1);
}
