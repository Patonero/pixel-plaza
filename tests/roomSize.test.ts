import { describe, expect, it } from 'vitest';
import {
  WORLD_HEIGHT,
  WORLD_PADDING,
  WORLD_WIDTH,
  clampToWorld,
  findPath,
  getRoomDefinition,
  getRoomSize,
  hasWalkLine,
  resolveCollisions,
} from '../shared/world.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

// The grove's size comes from its map file, so a map edit never breaks these tests
const groveMap = ROOM_MAPS.find((m) => m.id === 'lantern-grove') as { width?: number; height?: number };
const GROVE = { width: groveMap.width ?? WORLD_WIDTH, height: groveMap.height ?? WORLD_HEIGHT };

describe('per-room world sizes', () => {
  it('defaults to 1200x800 and returns a stable object', () => {
    expect(getRoomSize('sunbeam-plaza')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('club:abc')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('dungeon:sunken-crypt:x')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('home:u1')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('lantern-grove')).toEqual(GROVE);
    expect(getRoomSize('lantern-grove')).toBe(getRoomSize('lantern-grove'));
  });

  it('clamps to each room bounds', () => {
    expect(clampToWorld(5000, 5000).x).toBe(WORLD_WIDTH - WORLD_PADDING);
    expect(clampToWorld(5000, 5000, 'lantern-grove')).toEqual({
      x: GROVE.width - WORLD_PADDING,
      y: GROVE.height - WORLD_PADDING,
    });
    expect(clampToWorld(GROVE.width - 100, 300, 'lantern-grove')).toEqual({ x: GROVE.width - 100, y: 300 });
  });

  it('paths across the grove', () => {
    const from = getRoomDefinition('lantern-grove').defaultSpawn;
    const to = { x: GROVE.width - 160, y: GROVE.height - 200 };
    const path = findPath('lantern-grove', from, to);
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual(resolveCollisions(to.x, to.y, 16, 'lantern-grove'));
    let prev = from;
    for (const pt of path) {
      expect(hasWalkLine('lantern-grove', prev, pt)).toBe(true);
      prev = pt;
    }
  });

  it('keeps grove content inside the room', () => {
    const { width, height } = getRoomSize('lantern-grove');
    const def = getRoomDefinition('lantern-grove');
    const points = [
      ...def.props,
      ...def.obstacles,
      ...def.portals,
      ...(def.mobSpawns ?? []),
    ];
    for (const p of points) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(width);
      expect(p.y).toBeLessThan(height);
    }
  });
});
