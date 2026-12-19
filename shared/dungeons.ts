/**
 * Arcadey group dungeon data (#120): run cadence, zone pools and the run-buff catalog.
 * Ids, labels and kinds live here; every number lives in COMBAT_TUNING.dungeonRun.
 */
import type { DungeonId } from './combat.js';

export const ROOM_KINDS = ['intro', 'combat', 'twist', 'rest', 'elite', 'boss'] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

/** Fixed 6-room cadence; index 3 is always the rest room. */
export const RUN_CADENCE: readonly RoomKind[] = ['intro', 'combat', 'twist', 'rest', 'elite', 'boss'];

export type LightingPreset = 'act1' | 'act2' | 'boss';
export const LIGHTING_BY_ROOM: readonly LightingPreset[] = ['act1', 'act1', 'act1', 'act2', 'act2', 'boss'];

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

export interface DungeonZoneDef {
  id: DungeonId;
  seedPrefix: string;
  /** Handcrafted arena template ids per room kind (#122/#126 define the arenas). */
  templates: Record<RoomKind, readonly string[]>;
  /** Encounter ids per room kind; rest has none (#124 director resolves them). */
  encounters: Record<Exclude<RoomKind, 'rest'>, readonly string[]>;
  twistMutators: readonly string[];
}

export const DUNGEON_ZONES: Record<DungeonId, DungeonZoneDef> = {
  'sunken-crypt': {
    id: 'sunken-crypt',
    seedPrefix: 'CRYPT',
    templates: {
      intro: ['crypt-intro'],
      combat: ['crypt-combat-a', 'crypt-combat-b'],
      twist: ['crypt-twist'],
      rest: ['crypt-rest'],
      elite: ['crypt-elite'],
      boss: ['crypt-boss'],
    },
    encounters: {
      intro: ['crypt-warmup'],
      combat: ['crypt-shade-pack', 'crypt-mixed-pack'],
      twist: ['crypt-hazard-pack'],
      elite: ['crypt-elite-pack'],
      boss: ['crypt-warden'],
    },
    twistMutators: ['ember-vents', 'hasted-elites'],
  },
  'eclipse-sanctum': {
    id: 'eclipse-sanctum',
    seedPrefix: 'SANCT',
    templates: {
      intro: ['sanctum-intro'],
      combat: ['sanctum-combat-a', 'sanctum-combat-b'],
      twist: ['sanctum-twist'],
      rest: ['sanctum-rest'],
      elite: ['sanctum-elite'],
      boss: ['sanctum-boss'],
    },
    encounters: {
      intro: ['sanctum-warmup'],
      combat: ['sanctum-wisp-pack', 'sanctum-mixed-pack'],
      twist: ['sanctum-hazard-pack'],
      elite: ['sanctum-elite-pack'],
      boss: ['eclipse-archon'],
    },
    twistMutators: ['ember-vents', 'hasted-elites'],
  },
};
