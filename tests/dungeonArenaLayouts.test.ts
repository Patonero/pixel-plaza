import { describe, expect, it } from 'vitest';
import { DUNGEON_ZONES, ROOM_KINDS } from '../shared/dungeons.js';
import {
  DUNGEON_ARENA_IDS,
  DUNGEON_ROOM_DEFINITIONS,
  PLAYER_RADIUS,
  navReachable,
  resolveCollisions,
} from '../shared/world.js';

describe('dungeon arena layouts (#126)', () => {
  it.each(DUNGEON_ARENA_IDS)('%s: nav grid reaches every spawn, enemy zone and the exit', (id) => {
    const arena = DUNGEON_ROOM_DEFINITIONS[id].arena!;
    expect(arena).toBeTruthy();
    const origin = arena.playerSpawns[0]!;
    for (const spawn of arena.playerSpawns) {
      expect(resolveCollisions(spawn.x, spawn.y, PLAYER_RADIUS, id)).toEqual(spawn);
      expect(navReachable(id, origin, spawn)).toBe(true);
    }
    for (const z of arena.enemyZones) {
      expect(navReachable(id, origin, { x: z.x + z.width / 2, y: z.y + z.height / 2 })).toBe(true);
    }
    const gate = arena.exitGate;
    expect(navReachable(id, origin, { x: gate.x - 8, y: gate.y + gate.height / 2 })).toBe(true);
    if (arena.readyPad) {
      const pad = arena.readyPad;
      expect(navReachable(id, origin, { x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 })).toBe(true);
    }
  });

  it('every zone template exists; rest arenas have a Ready Pad', () => {
    for (const zone of Object.values(DUNGEON_ZONES)) {
      for (const kind of ROOM_KINDS) {
        expect(zone.templates[kind].length).toBeGreaterThan(0);
        for (const id of zone.templates[kind]) {
          expect(DUNGEON_ROOM_DEFINITIONS[id].arena).toBeTruthy();
          if (kind === 'rest') expect(DUNGEON_ROOM_DEFINITIONS[id].arena!.readyPad).toBeTruthy();
        }
      }
    }
  });

  it('crypt combat arenas keep the top and east band clear (e2e walks it blind to the gate)', () => {
    for (const id of DUNGEON_ZONES['sunken-crypt'].templates.combat) {
      for (let x = 640; x <= 1150; x += 30) expect(resolveCollisions(x, 60, PLAYER_RADIUS, id)).toEqual({ x, y: 60 });
      for (let y = 60; y <= 420; y += 30) expect(resolveCollisions(1150, y, PLAYER_RADIUS, id)).toEqual({ x: 1150, y });
    }
  });
});
