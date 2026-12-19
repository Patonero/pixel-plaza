import { describe, expect, it } from 'vitest';
import { evictOtherArenaLayers, isArenaTemplate } from '../client/world/canvasUtils.js';
import { DUNGEON_ROOM_DEFINITIONS, WORLD_HEIGHT, WORLD_WIDTH, cryptArena } from '../shared/world.js';

describe('larger rooms groundwork (#167)', () => {
  it('keeps one run-arena static layer at most, whatever order arenas load in', () => {
    const cache = new Map<string, number>([
      ['plaza', 1],
      ['lantern-grove', 1],
    ]);
    for (const id of Object.keys(DUNGEON_ROOM_DEFINITIONS)) {
      evictOtherArenaLayers(cache, id);
      cache.set(id, 1);
      expect([...cache.keys()].filter(isArenaTemplate).length, id).toBeLessThanOrEqual(1);
    }
    // Non-arena rooms are never evicted
    expect(cache.has('plaza')).toBe(true);
    expect(cache.has('lantern-grove')).toBe(true);
  });

  it('builds an arena of any size with its own spawns and gates; the default stays 1200x800 with two east gates', () => {
    const big = cryptArena('crypt-hall-a', {
      name: 'Test Expanse',
      zones: [],
      obstacles: [],
      enemyZones: [],
      width: 2400,
      height: 1600,
      spawns: [{ x: 200, y: 800 }],
      gates: [{ x: 2324, y: 740, width: 40, height: 120 }],
    });
    expect(big.width).toBe(2400);
    expect(big.height).toBe(1600);
    expect(big.defaultSpawn).toEqual({ x: 200, y: 800 });
    expect(big.arena?.playerSpawns).toEqual([{ x: 200, y: 800 }]);
    expect(big.arena?.exitGates).toEqual([{ kind: 'rect', id: 'crypt-hall-a-exit-0', x: 2324, y: 740, width: 40, height: 120 }]);

    const std = DUNGEON_ROOM_DEFINITIONS['crypt-hall-a'];
    expect(std.width ?? WORLD_WIDTH).toBe(WORLD_WIDTH);
    expect(std.height ?? WORLD_HEIGHT).toBe(WORLD_HEIGHT);
    expect(std.arena?.exitGates).toHaveLength(2);
    for (const g of std.arena!.exitGates) expect(g.x + g.width).toBeLessThanOrEqual(WORLD_WIDTH);
  });
});
