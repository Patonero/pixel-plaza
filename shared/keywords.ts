/** Deepways keyword catalogue and trait resolver (#380). Names are placeholders: edit freely. */
import type { DungeonId, EnemyArchetype } from './combat.js';
import { COMBAT_TUNING } from './combatTuning.js';
import { DUNGEON_ZONES } from './dungeons.js';
import { hashString } from './prng.js';

/** Bump when keyword traits or the Deepways generator change. Older triples then give other dungeons. */
export const DEEPWAYS_GEN_VERSION = 1;

export const KEYWORD_SLOTS = ['A', 'B', 'C'] as const;
export type KeywordSlot = (typeof KEYWORD_SLOTS)[number];

/** Elements are cosmetic in the prototype: tint, roster bias, affix bias, loot theme. */
export const ELEMENT_IDS = ['fire', 'water', 'nature', 'wind', 'shadow'] as const;
export type ElementId = (typeof ELEMENT_IDS)[number];

export const FAMILY_IDS = ['hollow', 'thorned', 'restless', 'ironbound', 'skittering'] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];

export interface FamilyDef {
  id: FamilyId;
  /** Base zone: boss spawn, lighting and other zone data the runner reads */
  dungeonId: DungeonId;
  /** Enemy ids per archetype the director draws from */
  roster: Record<EnemyArchetype, readonly string[]>;
}

// shortcut: rosters reuse existing enemies, #387 adds family enemies
export const FAMILIES: Record<FamilyId, FamilyDef> = {
  hollow: { id: 'hollow', dungeonId: 'sunken-crypt', roster: DUNGEON_ZONES['sunken-crypt'].roster },
  thorned: {
    id: 'thorned',
    dungeonId: 'sunken-crypt',
    roster: { swarmer: ['grove-wisp'], bruiser: ['moss-bramble'], ranged: ['crypt-shade'], disruptor: ['crypt-hexer'], elite: ['lantern-stag'] },
  },
  restless: { id: 'restless', dungeonId: 'eclipse-sanctum', roster: DUNGEON_ZONES['eclipse-sanctum'].roster },
  ironbound: {
    id: 'ironbound',
    dungeonId: 'eclipse-sanctum',
    roster: { swarmer: ['crypt-skitter'], bruiser: ['crypt-brute'], ranged: ['crypt-shade'], disruptor: ['crypt-hexer'], elite: ['crypt-knight', 'eclipse-sentinel'] },
  },
  skittering: {
    id: 'skittering',
    dungeonId: 'sunken-crypt',
    roster: { swarmer: ['crypt-skitter', 'star-mote'], bruiser: ['moss-bramble'], ranged: ['crypt-shade'], disruptor: ['crypt-hexer'], elite: ['crypt-knight'] },
  },
};

export interface KeywordDef {
  /** Stable id: saved in ownership records and seeds. Never rename. */
  id: string;
  label: string;
  slot: KeywordSlot;
  /** Index in its slot; drives the level, floor and loot knobs */
  tier: number;
  element?: ElementId;
  family?: FamilyId;
}

const slotWords = (slot: KeywordSlot, words: readonly [string, ElementId | FamilyId | null][]): KeywordDef[] =>
  words.map(([label, tag], tier) => ({
    id: label.toLowerCase(),
    label,
    slot,
    tier,
    ...(slot === 'A' ? { element: tag as ElementId } : slot === 'B' ? { family: tag as FamilyId } : {}),
  }));

export const KEYWORDS: readonly KeywordDef[] = [
  ...slotWords('A', [['Ember', 'fire'], ['Tidal', 'water'], ['Verdant', 'nature'], ['Gale', 'wind'], ['Gloam', 'shadow']]),
  ...slotWords('B', [['Hollow', 'hollow'], ['Thorned', 'thorned'], ['Restless', 'restless'], ['Ironbound', 'ironbound'], ['Skittering', 'skittering']]),
  ...slotWords('C', [['Shallow', null], ['Mossy', null], ['Deep', null], ['Forgotten', null], ['Abyssal', null]]),
];

const KEYWORD_BY_ID = new Map(KEYWORDS.map((k) => [k.id, k]));

export function isValidKeywordId(id: unknown): id is string {
  return typeof id === 'string' && KEYWORD_BY_ID.has(id);
}

/** Granted once on the first Deepways visit (#388) */
export const STARTER_KEYWORD_IDS: readonly string[] = ['ember', 'verdant', 'hollow', 'thorned', 'shallow', 'mossy'];

/** How a keyword was acquired: stored in user_keywords.source */
export type KeywordSource = 'starter' | 'chest' | 'idol' | 'rank';

export function getKeyword(id: string): KeywordDef | undefined {
  return KEYWORD_BY_ID.get(id);
}

/** Keyword ids in slot order A, B, C */
export type KeywordTriple = readonly [string, string, string];

export interface DeepwaysTraits {
  element: ElementId;
  family: FamilyId;
  level: number;
  floors: number;
  lootTier: number;
}

/** True when the value is three known ids, one per slot, in slot order. Use at trust boundaries. */
export function isValidTriple(value: unknown): value is KeywordTriple {
  return (
    Array.isArray(value) &&
    value.length === KEYWORD_SLOTS.length &&
    KEYWORD_SLOTS.every((slot, i) => isValidKeywordId(value[i]) && KEYWORD_BY_ID.get(value[i])!.slot === slot)
  );
}

/** Traits of a triple; null when it is not a valid ordered triple. */
export function resolveTraits(triple: readonly unknown[]): DeepwaysTraits | null {
  if (!isValidTriple(triple)) return null;
  const [a, b, c] = triple.map((id) => KEYWORD_BY_ID.get(id)!);
  const t = COMBAT_TUNING.deepways;
  const level = t.levelBase + c!.tier * t.levelStepC + (a!.tier + b!.tier) * t.levelStepAB;
  return {
    element: a!.element!,
    family: b!.family!,
    level,
    floors: t.floorsBase + Math.floor(c!.tier * t.floorsPerTierC),
    lootTier: 1 + Math.floor((level - t.levelBase) / Math.max(1, t.lootTierLevels)),
  };
}

/** Seed for a triple: the same words always give the same dungeon. 8 hex chars. */
export function deepwaysSeed(triple: KeywordTriple): string {
  return hashString(`${DEEPWAYS_GEN_VERSION}|${triple.join('|')}`).toString(16).padStart(8, '0');
}
