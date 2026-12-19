import { describe, expect, it } from 'vitest';
import { COMBAT_TUNING, TUNING_KNOBS } from '../shared/combatTuning';
import {
  GENERATOR_VERSION,
  createDungeonSeed,
  generateDungeon,
  getNode,
  isValidDungeonSeed,
  type DungeonSeedSpec,
} from '../shared/dungeonGenerator';
import { ACT_NODE_KINDS, DUNGEON_ZONES, actOfRow, MAP_ACT_COLUMNS, MAP_ROWS, RUN_BUFF_IDS, isMerchantKind } from '../shared/dungeons';
import { createStream, mulberry32, pickDistinct } from '../shared/prng';

const spec = (seed: string, overrides: Partial<DungeonSeedSpec> = {}): DungeonSeedSpec => ({
  seed,
  generatorVersion: GENERATOR_VERSION,
  dungeonId: 'sunken-crypt',
  difficulty: 'normal',
  ...overrides,
});

const seeds = Array.from({ length: 40 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 1)));
const manySeeds = Array.from({ length: 200 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 1)));

const ROW_IDS = (g: ReturnType<typeof generateDungeon>, row: number) => g.nodes.filter((n) => n.row === row).map((n) => n.id);

describe('seeded dungeon generator (#120, #163)', () => {
  it('is deterministic for the same spec and varies across seeds', () => {
    expect(generateDungeon(spec('CRYPT-7K4M9P'))).toEqual(generateDungeon(spec('CRYPT-7K4M9P')));
    const distinct = new Set(seeds.map((s) => JSON.stringify(generateDungeon(spec(s)).nodes)));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it('builds the ladder map from the zone pools and keeps the map rules', () => {
    const seen = new Set<string>();
    for (const dungeonId of ['sunken-crypt', 'eclipse-sanctum'] as const) {
      const zone = DUNGEON_ZONES[dungeonId];
      for (const s of manySeeds) {
        const g = generateDungeon(spec(s, { dungeonId }));
        expect(getNode(g, g.entryId).kind).toBe('intro');
        expect(getNode(g, g.bossId).kind).toBe('boss');
        let prevTreasure = false;
        let act1Elites = 0;
        MAP_ROWS.forEach((rowDef, row) => {
          const nodes = g.nodes.filter((n) => n.row === row);
          if ('kind' in rowDef) {
            expect(nodes.map((n) => n.kind)).toEqual([rowDef.kind]);
          } else {
            expect(nodes).toHaveLength(MAP_ACT_COLUMNS);
            const kinds = nodes.map((n) => n.kind);
            expect(new Set(kinds).size).toBe(kinds.length);
            expect(kinds).toContain('combat');
            if (rowDef.act === 1) act1Elites += kinds.filter((k) => k === 'elite').length;
            expect(prevTreasure && kinds.includes('treasure')).toBe(false);
          }
          prevTreasure = nodes.some((n) => n.kind === 'treasure');
          for (const n of nodes) {
            seen.add(n.kind);
            expect(n.next).toEqual(ROW_IDS(g, row + 1));
            expect(zone.templates[n.kind]).toContain(n.templateId);
            const encounters = zone.encounters[n.kind];
            if (encounters?.length) expect(encounters).toContain(n.encounterId);
            else expect(n.encounterId).toBeNull();
            if (isMerchantKind(n.kind)) {
              expect(n.merchantOfferIds).toHaveLength(Math.min(COMBAT_TUNING.dungeonRun.merchantOfferCount, RUN_BUFF_IDS.length));
              expect(new Set(n.merchantOfferIds).size).toBe(n.merchantOfferIds!.length);
            } else if (n.kind === 'event') {
              expect(n.merchantOfferIds).toHaveLength(1);
            } else {
              expect(n.merchantOfferIds).toBeUndefined();
            }
            expect(n.mutatorId === null).toBe(n.kind !== 'twist');
          }
        });
        expect(act1Elites).toBeLessThanOrEqual(1);
      }
    }
    for (const k of ACT_NODE_KINDS) expect(seen.has(k), k).toBe(true);
  });

  it('draws each node from its own stream: other nodes changing kind never changes its content', () => {
    for (const s of seeds) {
      const before = generateDungeon(spec(s));
      const weights = COMBAT_TUNING.dungeonRun.map.weights;
      const saved = { ...weights };
      weights.treasure = 0;
      weights.twist = 9;
      try {
        const after = generateDungeon(spec(s));
        for (const n of after.nodes) {
          const old = getNode(before, n.id);
          if (old.kind === n.kind) expect(n).toEqual(old);
        }
      } finally {
        Object.assign(weights, saved);
      }
    }
  });

  it('keeps layout and encounters stable when only the merchant roll changes', () => {
    const before = generateDungeon(spec('CRYPT-7K4M9P'));
    const saved = COMBAT_TUNING.dungeonRun.merchantOfferCount;
    COMBAT_TUNING.dungeonRun.merchantOfferCount = Math.max(1, saved - 1);
    const after = generateDungeon(spec('CRYPT-7K4M9P'));
    COMBAT_TUNING.dungeonRun.merchantOfferCount = saved;
    const strip = (d: typeof before) => d.nodes.map(({ merchantOfferIds: _, ...rest }) => rest);
    expect(strip(after)).toEqual(strip(before));
    const rest = (d: typeof before) => d.nodes.find((n) => n.kind === 'rest')!.merchantOfferIds;
    expect(rest(after)).not.toEqual(rest(before));
  });

  it('labels the HUD act per row: intro and Act 1 rows read 1, the rest room onward reads 2 (#166)', () => {
    MAP_ROWS.forEach((def, row) => {
      if ('act' in def) expect(actOfRow(row)).toBe(def.act);
    });
    expect(actOfRow(0)).toBe(1);
    expect(actOfRow(MAP_ROWS.findIndex((r) => 'kind' in r && r.kind === 'rest'))).toBe(2);
    expect(actOfRow(MAP_ROWS.length - 1)).toBe(2);
  });

  it('isolates sub-streams and keeps distinct picks unique', () => {
    expect(createStream('CRYPT-7K4M9P', 'layout')()).not.toBe(createStream('CRYPT-7K4M9P', 'merchant')());
    expect(pickDistinct(mulberry32(7), [1, 2, 3], 10).sort()).toEqual([1, 2, 3]);
  });

  it('creates readable seeds with the zone prefix', () => {
    for (const s of seeds) expect(isValidDungeonSeed(s) && s.startsWith('CRYPT-')).toBe(true);
    expect(createDungeonSeed('eclipse-sanctum', mulberry32(3))).toMatch(/^SANCT-/);
    expect(isValidDungeonSeed('CRYPT-0O1IL0')).toBe(false);
  });

  it('exposes every dungeonRun number as a tuning knob', () => {
    const paths = new Set(TUNING_KNOBS.map((k) => k.path));
    const walk = (obj: object, prefix: string): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        typeof v === 'number' ? [`${prefix}.${k}`] : walk(v as object, `${prefix}.${k}`)
      );
    const missing = walk(COMBAT_TUNING.dungeonRun, 'tuning.dungeonRun').filter((p) => !paths.has(p));
    expect(missing).toEqual([]);
  });
});
