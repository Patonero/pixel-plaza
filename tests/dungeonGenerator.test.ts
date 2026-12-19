import { describe, expect, it } from 'vitest';
import { COMBAT_TUNING, TUNING_KNOBS } from '../shared/combatTuning';
import {
  GENERATOR_VERSION,
  createDungeonSeed,
  generateDungeon,
  isValidDungeonSeed,
  type DungeonSeedSpec,
} from '../shared/dungeonGenerator';
import { DUNGEON_ZONES, RUN_BUFF_IDS, RUN_CADENCE } from '../shared/dungeons';
import { createStream, mulberry32, pickDistinct } from '../shared/prng';

const spec = (seed: string, overrides: Partial<DungeonSeedSpec> = {}): DungeonSeedSpec => ({
  seed,
  generatorVersion: GENERATOR_VERSION,
  dungeonId: 'sunken-crypt',
  difficulty: 'normal',
  ...overrides,
});

const seeds = Array.from({ length: 40 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 1)));

describe('seeded dungeon generator (#120)', () => {
  it('is deterministic for the same spec and varies across seeds', () => {
    expect(generateDungeon(spec('CRYPT-7K4M9P'))).toEqual(generateDungeon(spec('CRYPT-7K4M9P')));
    const distinct = new Set(seeds.map((s) => JSON.stringify(generateDungeon(spec(s)).rooms)));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it('always builds the fixed cadence from the zone pools', () => {
    for (const dungeonId of ['sunken-crypt', 'eclipse-sanctum'] as const) {
      const zone = DUNGEON_ZONES[dungeonId];
      for (const s of seeds) {
        const { rooms } = generateDungeon(spec(s, { dungeonId }));
        expect(rooms.map((r) => r.kind)).toEqual(RUN_CADENCE);
        expect(rooms[3]!.kind).toBe('rest');
        expect(rooms[5]!.kind).toBe('boss');
        for (const room of rooms) {
          expect(zone.templates[room.kind]).toContain(room.templateId);
          if (room.kind === 'rest') {
            expect(room.encounterId).toBeNull();
            const offers = room.merchantOfferIds!;
            expect(offers).toHaveLength(Math.min(COMBAT_TUNING.dungeonRun.merchantOfferCount, RUN_BUFF_IDS.length));
            expect(new Set(offers).size).toBe(offers.length);
          } else {
            expect(zone.encounters[room.kind]).toContain(room.encounterId);
            expect(room.merchantOfferIds).toBeUndefined();
          }
          expect(room.mutatorId === null).toBe(room.kind !== 'twist');
        }
      }
    }
  });

  it('keeps layout and encounters stable when only the merchant roll changes', () => {
    const before = generateDungeon(spec('CRYPT-7K4M9P'));
    COMBAT_TUNING.dungeonRun.merchantOfferCount = Math.max(1, COMBAT_TUNING.dungeonRun.merchantOfferCount - 1);
    const after = generateDungeon(spec('CRYPT-7K4M9P'));
    const strip = (d: typeof before) => d.rooms.map(({ merchantOfferIds: _, ...rest }) => rest);
    expect(strip(after)).toEqual(strip(before));
    expect(after.rooms[3]!.merchantOfferIds).not.toEqual(before.rooms[3]!.merchantOfferIds);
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
