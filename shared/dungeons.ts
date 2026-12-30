/**
 * Arcadey group dungeon data (#120): run cadence, zone pools and the run-buff catalog.
 * Ids, labels and kinds live here; every number lives in COMBAT_TUNING.dungeonRun.
 */
import type { DungeonId, EnemyArchetype } from './combat.js';
import type { DungeonArenaId } from './world.js';

/** `stairs`: Deepways only (#382) */
export const ROOM_KINDS = ['intro', 'combat', 'twist', 'rest', 'elite', 'boss', 'treasure', 'event', 'shop', 'stairs'] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];
/** Kinds a route-map act row can roll (#163); weights live in COMBAT_TUNING.dungeonRun.map.weights. */
export const ACT_NODE_KINDS = ['combat', 'twist', 'elite', 'treasure', 'event', 'shop'] as const;
export type ActNodeKind = (typeof ACT_NODE_KINDS)[number];
/** Door plate / map icon per node kind (#164, #166). */
export const NODE_KIND_ICONS: Record<RoomKind, string> = {
  intro: '🕯️',
  combat: '⚔️',
  twist: '🌀',
  rest: '🔥',
  elite: '💀',
  boss: '👑',
  treasure: '🎁',
  event: '⛩️',
  shop: '🛒',
  stairs: '🪜',
};
/** Door plate / HUD label per node kind (1 word). */
export const NODE_KIND_LABELS: Record<RoomKind, string> = {
  intro: 'Start',
  combat: 'Fight',
  twist: 'Twist',
  rest: 'Rest',
  elite: 'Elite',
  boss: 'Boss',
  treasure: 'Chest',
  event: 'Shrine',
  shop: 'Shop',
  stairs: 'Stairs',
};

/**
 * Route-map ladder (#163): one row per step. A fixed kind is a single merge node;
 * an act row holds MAP_ACT_COLUMNS nodes, and every node links to every node of the next row.
 */
export type MapRowDef = { kind: 'intro' | 'rest' | 'elite' | 'boss' } | { act: 1 | 2 };
export const MAP_ROWS: readonly MapRowDef[] = [
  { kind: 'intro' },
  { act: 1 },
  { act: 1 },
  { act: 1 },
  { kind: 'rest' },
  { act: 2 },
  { act: 2 },
  { act: 2 },
  { kind: 'elite' },
  { kind: 'boss' },
];
export const MAP_ACT_COLUMNS = 2;
/** Act shown in the HUD for a map row (#166): the intro opens Act 1; the rest room starts Act 2. */
export function actOfRow(row: number): 1 | 2 {
  const def = MAP_ROWS[row];
  if (def && 'act' in def) return def.act;
  return row < MAP_ROWS.findIndex((r) => 'kind' in r && r.kind === 'rest') ? 1 : 2;
}
/** Clock and merchant: rest pauses the run clock; shop does not. */
export const isMerchantKind = (kind: RoomKind): boolean => kind === 'rest' || kind === 'shop';

export const LIGHTING_PRESETS = ['act1', 'act2', 'boss'] as const;
export type LightingPreset = (typeof LIGHTING_PRESETS)[number];
/** Darkness tint per act; alpha and light radii live in COMBAT_TUNING.dungeonRun.lighting */
export const LIGHTING_TINTS: Record<LightingPreset, string> = {
  act1: '#0b1226',
  act2: '#1c0e06',
  boss: '#16061f',
};
/** Sanctum arenas (#133) keep the act alphas but get a violet night instead of the Crypt's blue and amber */
export const SANCTUM_LIGHTING_TINTS: Record<LightingPreset, string> = {
  act1: '#120a2a',
  act2: '#1f0d26',
  boss: '#16061f',
};
/** Lighting from act and node kind (#163): Act 1 is blue, rest and Act 2 amber, the boss violet. */
export function lightingFor(row: MapRowDef, kind: RoomKind): LightingPreset {
  if (kind === 'boss') return 'boss';
  return 'act' in row ? (row.act === 1 ? 'act1' : 'act2') : row.kind === 'intro' ? 'act1' : 'act2';
}

/** Post-run highlight cards (TDD 4.4), in allocation priority order. */
export const AWARD_CARDS = [
  { id: 'heavy-hitter', label: 'Heavy Hitter' },
  { id: 'poise-breaker', label: 'Poise Breaker' },
  { id: 'clutch-medic', label: 'Clutch Medic' },
  { id: 'untouchable', label: 'Untouchable' },
  { id: 'crowd-sweeper', label: 'Crowd Sweeper' },
  { id: 'floor-inspector', label: 'Floor Inspector' },
] as const;
export type AwardCardId = (typeof AWARD_CARDS)[number]['id'];
export type RunRank = 'S' | 'A' | 'B' | 'C';

export type RunBuffStat = 'damageMult' | 'hasteMult' | 'poiseDamageMult' | 'abilityCooldownMult';
export const RUN_BUFF_IDS = ['quick-hands', 'heavy-impact', 'keen-edge', 'arcane-cadence'] as const;
export type RunBuffId = (typeof RUN_BUFF_IDS)[number];

export interface RunBuffDef {
  id: RunBuffId;
  label: string;
  stat: RunBuffStat;
}

export const RUN_BUFFS: Record<RunBuffId, RunBuffDef> = {
  'quick-hands': { id: 'quick-hands', label: 'Quick Hands', stat: 'hasteMult' },
  'heavy-impact': { id: 'heavy-impact', label: 'Heavy Impact', stat: 'poiseDamageMult' },
  'keen-edge': { id: 'keen-edge', label: 'Keen Edge', stat: 'damageMult' },
  // Tuned as a positive reduction (knob min is 0): cooldown × (1 - delta)
  'arcane-cadence': { id: 'arcane-cadence', label: 'Arcane Cadence', stat: 'abilityCooldownMult' },
};

/** Mutators the twist room can roll; each id needs a server effect (#124). */
export const TWIST_MUTATOR_IDS = ['hasted-elites', 'blackout', 'volatile', 'frenzy'] as const;
export type TwistMutatorId = (typeof TWIST_MUTATOR_IDS)[number];
/** HUD chip label per mutator (#161). */
export const MUTATOR_LABELS: Record<TwistMutatorId, string> = {
  'hasted-elites': 'Hasted',
  blackout: 'Blackout',
  volatile: 'Volatile',
  frenzy: 'Frenzy',
};

/** Room events (#158): one seeded hook per combat-type room; each id needs a run effect in server/dungeonRun.ts. */
export const ROOM_EVENT_IDS = ['rune-pulse', 'survive', 'priority-target', 'hold-plates', 'brazier-order'] as const;
export type RoomEventId = (typeof ROOM_EVENT_IDS)[number];
/** HUD chip label per event (1–2 words). */
export const ROOM_EVENT_LABELS: Record<RoomEventId, string> = {
  'rune-pulse': 'Rune Pulse',
  survive: 'Survive',
  'priority-target': 'Thief',
  'hold-plates': 'Plates',
  'brazier-order': 'Braziers',
};
/** Enemy spawned by the priority-target event; killing it clears the room. */
export const PRIORITY_TARGET_ENEMY_ID = 'lantern-thief';
const RUN_ROOM_EVENTS: Partial<Record<RoomKind, readonly RoomEventId[]>> = {
  combat: ['rune-pulse', 'survive', 'priority-target', 'hold-plates'],
  twist: ['rune-pulse', 'survive', 'hold-plates', 'brazier-order'],
  elite: ['rune-pulse'],
};

export interface EncounterSlot {
  archetype: EnemyArchetype;
  count: number;
}

/** Waves spawn in order, each after the last is cleared; `boss` adds the zone boss as a final wave. */
export interface EncounterDef {
  waves: readonly (readonly EncounterSlot[])[];
  boss?: boolean;
}

const w = (archetype: EnemyArchetype, count: number): EncounterSlot => ({ archetype, count });

export const ENCOUNTERS: Record<string, EncounterDef> = {
  // Phase 2 tuning pass (#155): 3–4 denser waves per room (more bodies, same per-enemy HP); ≤ 6 alive per wave
  'crypt-warmup': { waves: [[w('swarmer', 3)], [w('swarmer', 2), w('ranged', 1)]] },
  'crypt-shade-pack': {
    waves: [
      [w('ranged', 2), w('swarmer', 3)],
      [w('bruiser', 1), w('disruptor', 1), w('swarmer', 3)],
      [w('ranged', 2), w('bruiser', 2)],
      [w('disruptor', 1), w('ranged', 1), w('bruiser', 1), w('swarmer', 3)],
    ],
  },
  'crypt-mixed-pack': {
    waves: [
      [w('bruiser', 1), w('swarmer', 4)],
      [w('disruptor', 1), w('ranged', 2), w('swarmer', 2)],
      [w('bruiser', 2), w('swarmer', 3)],
      [w('ranged', 2), w('disruptor', 1), w('bruiser', 1), w('swarmer', 2)],
    ],
  },
  'crypt-hazard-pack': {
    waves: [
      [w('swarmer', 4), w('disruptor', 1)],
      [w('bruiser', 2), w('ranged', 1), w('swarmer', 2)],
      [w('disruptor', 2), w('ranged', 2)],
      [w('bruiser', 2), w('swarmer', 4)],
    ],
  },
  'crypt-elite-pack': {
    waves: [
      [w('swarmer', 3), w('disruptor', 1)],
      [w('ranged', 2), w('bruiser', 2)],
      [w('disruptor', 1), w('ranged', 1), w('swarmer', 3)],
      [w('elite', 1), w('swarmer', 3)],
    ],
  },
  'crypt-warden': { waves: [], boss: true },
  'sanctum-warmup': { waves: [[w('swarmer', 3)], [w('swarmer', 2), w('ranged', 1)]] },
  'sanctum-wisp-pack': {
    waves: [
      [w('swarmer', 5)],
      [w('ranged', 2), w('disruptor', 1), w('swarmer', 2)],
      [w('bruiser', 2), w('swarmer', 3)],
      [w('ranged', 2), w('disruptor', 1), w('bruiser', 1), w('swarmer', 2)],
    ],
  },
  'sanctum-mixed-pack': {
    waves: [
      [w('bruiser', 1), w('ranged', 2), w('swarmer', 2)],
      [w('disruptor', 1), w('bruiser', 1), w('swarmer', 3)],
      [w('ranged', 2), w('swarmer', 3)],
      [w('bruiser', 2), w('disruptor', 1), w('swarmer', 2)],
    ],
  },
  'sanctum-hazard-pack': {
    waves: [
      [w('ranged', 2), w('swarmer', 2), w('disruptor', 1)],
      [w('bruiser', 2), w('swarmer', 3)],
      [w('disruptor', 2), w('ranged', 2)],
      [w('bruiser', 1), w('ranged', 1), w('swarmer', 4)],
    ],
  },
  'sanctum-elite-pack': {
    waves: [
      [w('swarmer', 3), w('ranged', 1)],
      [w('bruiser', 2), w('disruptor', 1), w('swarmer', 1)],
      [w('ranged', 2), w('swarmer', 3)],
      [w('elite', 1), w('disruptor', 1), w('swarmer', 2)],
    ],
  },
  'eclipse-archon': { waves: [], boss: true },
  // Phase adds (#160), referenced by BossPhaseDef.addWave; drawn from the run zone's roster
  'boss-adds-1': { waves: [[w('swarmer', 3), w('disruptor', 1)]] },
  'elite-adds': { waves: [[w('swarmer', 2), w('ranged', 1)]] },
};

export interface DungeonZoneDef {
  id: DungeonId;
  seedPrefix: string;
  /** Arena ids per room kind (#126 adds handcrafted arenas to the registry). */
  templates: Record<RoomKind, readonly DungeonArenaId[]>;
  /** treasure/event/shop have no fight; they reuse open arenas */
  /** ENCOUNTERS ids per room kind; rest has none. */
  encounters: Partial<Record<RoomKind, readonly string[]>>;
  twistMutators: readonly TwistMutatorId[];
  /** Room event pool per room kind (#158); kinds without a pool get no event. */
  roomEvents: Partial<Record<RoomKind, readonly RoomEventId[]>>;
  /** Enemy ids per archetype the director draws from. */
  roster: Record<EnemyArchetype, readonly string[]>;
}

const CRYPT_ROSTER: Record<EnemyArchetype, readonly string[]> = {
  swarmer: ['crypt-skitter'],
  bruiser: ['crypt-brute'],
  ranged: ['crypt-shade'],
  disruptor: ['crypt-hexer'],
  elite: ['crypt-knight'],
};

// Sanctum: its own swarmer and elite; bruiser, ranged and disruptor are shared with the Crypt
const SANCTUM_ROSTER: Record<EnemyArchetype, readonly string[]> = {
  swarmer: ['star-mote'],
  bruiser: ['crypt-brute'],
  ranged: ['crypt-shade'],
  disruptor: ['crypt-hexer'],
  elite: ['eclipse-sentinel'],
};

export const DUNGEON_ZONES: Record<DungeonId, DungeonZoneDef> = {
  'sunken-crypt': {
    id: 'sunken-crypt',
    seedPrefix: 'CRYPT',
    templates: {
      intro: ['crypt-intro'],
      combat: ['crypt-hall-a', 'crypt-hall-b', 'crypt-hall-c', 'crypt-expanse'],
      twist: ['crypt-twist'],
      rest: ['crypt-rest'],
      elite: ['crypt-elite'],
      // The legacy Crypt layout (Warden circle) is the boss arena
      boss: ['sunken-crypt'],
      treasure: ['crypt-hall-a', 'crypt-hall-b'],
      event: ['crypt-twist'],
      shop: ['crypt-rest'],
      // Route maps never roll stairs (Deepways only)
      stairs: ['crypt-twist'],
    },
    encounters: {
      intro: ['crypt-warmup'],
      combat: ['crypt-shade-pack', 'crypt-mixed-pack'],
      twist: ['crypt-hazard-pack'],
      elite: ['crypt-elite-pack'],
      boss: ['crypt-warden'],
    },
    twistMutators: TWIST_MUTATOR_IDS,
    roomEvents: RUN_ROOM_EVENTS,
    roster: CRYPT_ROSTER,
  },
  'eclipse-sanctum': {
    id: 'eclipse-sanctum',
    seedPrefix: 'SANCT',
    templates: {
      intro: ['sanctum-intro'],
      combat: ['sanctum-hall-a', 'sanctum-hall-b', 'sanctum-hall-c', 'sanctum-expanse'],
      twist: ['sanctum-twist'],
      rest: ['sanctum-rest'],
      elite: ['sanctum-elite'],
      // The legacy Sanctum layout (Eclipse Dais) is the boss arena
      boss: ['eclipse-sanctum'],
      treasure: ['sanctum-hall-a', 'sanctum-hall-b'],
      event: ['sanctum-twist'],
      shop: ['sanctum-rest'],
      stairs: ['sanctum-twist'],
    },
    encounters: {
      intro: ['sanctum-warmup'],
      combat: ['sanctum-wisp-pack', 'sanctum-mixed-pack'],
      twist: ['sanctum-hazard-pack'],
      elite: ['sanctum-elite-pack'],
      boss: ['eclipse-archon'],
    },
    twistMutators: TWIST_MUTATOR_IDS,
    roomEvents: RUN_ROOM_EVENTS,
    roster: SANCTUM_ROSTER,
  },
};
