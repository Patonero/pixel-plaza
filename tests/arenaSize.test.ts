import { describe, expect, it } from 'vitest';
import { evictOtherArenaLayers, isArenaTemplate } from '../client/world/canvasUtils.js';
import { DUNGEON_ROOM_DEFINITIONS, WORLD_HEIGHT, WORLD_WIDTH } from '../shared/world.js';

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

  it('arenas carry their own size, spawns and gates; the default stays 1200x800 with two east gates', () => {
    const big = DUNGEON_ROOM_DEFINITIONS['crypt-expanse'];
    expect(big.width).toBe(2400);
    expect(big.height).toBe(1600);
    expect(big.defaultSpawn).toEqual(big.arena?.playerSpawns[0]);
    expect(big.arena?.exitGates.map((g) => g.id)).toEqual(['crypt-expanse-exit-0', 'crypt-expanse-exit-1']);
    for (const g of big.arena!.exitGates) expect(g.x + g.width).toBeLessThanOrEqual(big.width!);

    const std = DUNGEON_ROOM_DEFINITIONS['crypt-hall-a'];
    expect(std.width ?? WORLD_WIDTH).toBe(WORLD_WIDTH);
    expect(std.height ?? WORLD_HEIGHT).toBe(WORLD_HEIGHT);
    expect(std.arena?.exitGates).toHaveLength(2);
    for (const g of std.arena!.exitGates) expect(g.x + g.width).toBeLessThanOrEqual(WORLD_WIDTH);
  });
});
