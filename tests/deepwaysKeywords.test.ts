import { describe, expect, it } from 'vitest';
import { ENEMY_DEFS } from '../shared/combat';
import { COMBAT_TUNING, TUNING_KNOBS } from '../shared/combatTuning';
import {
  DEEPWAYS_GEN_VERSION,
  ELEMENT_IDS,
  FAMILIES,
  FAMILY_IDS,
  KEYWORDS,
  KEYWORD_SLOTS,
  deepwaysSeed,
  isValidKeywordId,
  isValidTriple,
  resolveTraits,
  type KeywordTriple,
} from '../shared/keywords';
import { hashString } from '../shared/prng';

const bySlot = (slot: string) => KEYWORDS.filter((k) => k.slot === slot).map((k) => k.id);
const ALL_TRIPLES: KeywordTriple[] = bySlot('A').flatMap((a) => bySlot('B').flatMap((b) => bySlot('C').map((c) => [a, b, c] as const)));
const t = COMBAT_TUNING.deepways;

describe('Deepways keywords (#380)', () => {
  it('has 5 words per slot with unique stable ids', () => {
    for (const slot of KEYWORD_SLOTS) expect(bySlot(slot)).toHaveLength(5);
    expect(new Set(KEYWORDS.map((k) => k.id)).size).toBe(KEYWORDS.length);
    expect(bySlot('A')).toEqual(['ember', 'tidal', 'verdant', 'gale', 'gloam']);
    expect(bySlot('B')).toEqual(['hollow', 'thorned', 'restless', 'ironbound', 'skittering']);
    expect(bySlot('C')).toEqual(['shallow', 'mossy', 'deep', 'forgotten', 'abyssal']);
    expect(isValidKeywordId('ember')).toBe(true);
    expect(isValidKeywordId('Ember')).toBe(false);
    expect(isValidKeywordId(3)).toBe(false);
  });

  it('rejects unordered, short or unknown triples', () => {
    expect(isValidTriple(['ember', 'hollow', 'deep'])).toBe(true);
    expect(resolveTraits(['hollow', 'ember', 'deep'])).toBeNull();
    expect(resolveTraits(['ember', 'hollow'])).toBeNull();
    expect(resolveTraits(['ember', 'hollow', 'nope'])).toBeNull();
    expect(resolveTraits(['ember', 'tidal', 'deep'])).toBeNull();
  });

  it('family rosters use existing enemies for every archetype', () => {
    for (const id of FAMILY_IDS) {
      for (const ids of Object.values(FAMILIES[id].roster)) {
        expect(ids.length).toBeGreaterThan(0);
        for (const e of ids) expect(ENEMY_DEFS[e], e).toBeDefined();
      }
    }
  });

  it('resolves every triple; level is additive with C the large step', () => {
    for (const triple of ALL_TRIPLES) {
      const tr = resolveTraits(triple)!;
      const [a, b, c] = triple.map((id) => KEYWORDS.find((k) => k.id === id)!);
      expect(tr.element).toBe(a!.element);
      expect(tr.family).toBe(b!.family);
      expect(tr.level).toBe(t.levelBase + c!.tier * t.levelStepC + (a!.tier + b!.tier) * t.levelStepAB);
      expect(tr.floors).toBe(t.floorsBase + Math.floor(c!.tier * t.floorsPerTierC));
      expect(tr.lootTier).toBeGreaterThanOrEqual(1);
      expect(resolveTraits(triple)).toEqual(tr);
    }
    expect(t.levelStepC).toBeGreaterThan(t.levelStepAB);
  });

  it('distribution over all 125 triples is balanced and spans the range', () => {
    const traits = ALL_TRIPLES.map((tr) => resolveTraits(tr)!);
    expect(traits).toHaveLength(125);
    // No element or family takes more than one and a half fair shares
    for (const [ids, key] of [[ELEMENT_IDS, 'element'], [FAMILY_IDS, 'family']] as const) {
      for (const id of ids) {
        const share = traits.filter((x) => x[key] === id).length / traits.length;
        expect(share, `${key} ${id}`).toBeLessThanOrEqual(1.5 / ids.length);
      }
    }
    const levels = traits.map((x) => x.level);
    const tiers = KEYWORDS.length / KEYWORD_SLOTS.length - 1;
    expect(Math.min(...levels)).toBe(t.levelBase);
    expect(Math.max(...levels)).toBe(t.levelBase + tiers * t.levelStepC + 2 * tiers * t.levelStepAB);
    // No hole in the range wider than one C step
    const distinct = [...new Set(levels)].sort((x, y) => x - y);
    for (let i = 1; i < distinct.length; i++) expect(distinct[i]! - distinct[i - 1]!).toBeLessThanOrEqual(t.levelStepC);
    const floors = new Set(traits.map((x) => x.floors));
    expect(Math.min(...floors)).toBe(t.floorsBase);
    expect(Math.max(...floors)).toBe(t.floorsBase + Math.floor(tiers * t.floorsPerTierC));
    expect(new Set(traits.map((x) => x.lootTier)).size).toBeGreaterThan(1);
  });

  it('seed is a deterministic hash of version and ordered words', () => {
    const triple = ['gale', 'thorned', 'forgotten'] as const;
    expect(deepwaysSeed(triple)).toBe(deepwaysSeed(['gale', 'thorned', 'forgotten']));
    expect(deepwaysSeed(triple)).toBe(hashString(`${DEEPWAYS_GEN_VERSION}|gale|thorned|forgotten`).toString(16).padStart(8, '0'));
    expect(deepwaysSeed(triple)).toMatch(/^[0-9a-f]{8}$/);
    expect(new Set(ALL_TRIPLES.map(deepwaysSeed)).size).toBe(125);
  });

  it('every Deepways tuning number has a knob', () => {
    const paths = new Set(TUNING_KNOBS.map((k) => k.path));
    const missing = Object.keys(t).map((k) => `tuning.deepways.${k}`).filter((p) => !paths.has(p));
    expect(missing).toEqual([]);
  });
});
