/** Deepways keyword catalogue and trait resolver (#380). Names are placeholders: edit freely. */
import type { AffixId } from './affixes.js';
import type { DungeonId, EnemyArchetype } from './combat.js';
import { COMBAT_TUNING } from './combatTuning.js';
import { DUNGEON_ZONES } from './dungeons.js';
import { hashString } from './prng.js';

/** Bump when keyword traits or the Deepways generator change. Older triples then give other dungeons. */
export const DEEPWAYS_GEN_VERSION = 1;

export const KEYWORD_SLOTS = ['A', 'B', 'C'] as const;
export type KeywordSlot = (typeof KEYWORD_SLOTS)[number];
export const KEYWORD_SLOT_LABELS: Record<KeywordSlot, string> = { A: 'Element', B: 'Family', C: 'Depth' };

/** Elements are cosmetic in the prototype: tint, roster bias, affix bias, loot theme. */
export const ELEMENT_IDS = ['fire', 'water', 'nature', 'wind', 'shadow'] as const;
export type ElementId = (typeof ELEMENT_IDS)[number];

/** Element looks (#387): enemy ground aura and dungeon light colour */
export const ELEMENT_COLORS: Record<ElementId, { aura: string; ring: string; light: string }> = {
  fire: { aura: 'rgba(249, 115, 22, 0.32)', ring: 'rgba(251, 146, 60, 0.85)', light: '#2a0c04' },
  water: { aura: 'rgba(56, 189, 248, 0.3)', ring: 'rgba(125, 211, 252, 0.85)', light: '#04172a' },
  nature: { aura: 'rgba(74, 222, 128, 0.28)', ring: 'rgba(134, 239, 172, 0.85)', light: '#071f0c' },
  wind: { aura: 'rgba(226, 232, 240, 0.26)', ring: 'rgba(241, 245, 249, 0.85)', light: '#141a22' },
  shadow: { aura: 'rgba(168, 85, 247, 0.32)', ring: 'rgba(192, 132, 252, 0.85)', light: '#12051f' },
};

/** Affixes an element favours (#387); weight x `deepways.elementAffixBias` */
export const ELEMENT_AFFIXES: Record<ElementId, readonly AffixId[]> = {
  fire: ['molten', 'mortar'],
  water: ['overcharged'],
  nature: ['splitter'],
  wind: ['hasted'],
  shadow: ['jailer', 'volatile'],
};

/** Affix weights of an element: its favoured affixes get x `deepways.elementAffixBias`. */
export function elementAffixWeights(element: ElementId, base: Readonly<Record<AffixId, number>>): Record<AffixId, number> {
  const out = { ...base };
  for (const a of ELEMENT_AFFIXES[element]) out[a] = (out[a] ?? 0) * COMBAT_TUNING.deepways.elementAffixBias;
  return out;
}

/** Level multiplier (#387): x1 at `levelBase`, + perStep per level above it. */
export function deepwaysLevelScale(level: number, perStep: number): number {
  return 1 + Math.max(0, level - COMBAT_TUNING.deepways.levelBase) * perStep;
}

export const FAMILY_IDS = ['hollow', 'thorned', 'restless', 'ironbound', 'skittering'] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];

export interface FamilyDef {
  id: FamilyId;
  /** Base zone: boss spawn, lighting and other zone data the runner reads */
  dungeonId: DungeonId;
  /** Enemy ids per archetype the director draws from */
  roster: Record<EnemyArchetype, readonly string[]>;
}

// shortcut: rosters reuse existing enemies; add family enemies when a family needs its own look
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
    floors: Math.max(1, t.floorsBase + Math.floor(c!.tier * t.floorsPerTierC)),
    lootTier: 1 + Math.floor((level - t.levelBase) / Math.max(1, t.lootTierLevels)),
  };
}

/** Seed for a triple: the same words always give the same dungeon. 8 hex chars. */
export function deepwaysSeed(triple: KeywordTriple): string {
  return hashString(`${DEEPWAYS_GEN_VERSION}|${triple.join('|')}`).toString(16).padStart(8, '0');
}
