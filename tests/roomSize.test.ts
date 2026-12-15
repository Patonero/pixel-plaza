import { describe, expect, it } from 'vitest';
import { ROOM_ENEMY_SPAWNS } from '../shared/combat.js';
import {
  WORLD_HEIGHT,
  WORLD_PADDING,
  WORLD_WIDTH,
  clampToWorld,
  findPath,
  getRoomDefinition,
  getRoomSize,
  hasLineOfSight,
  resolveCollisions,
} from '../shared/world.js';

describe('per-room world sizes', () => {
  it('defaults to 1200x800 and returns a stable object', () => {
    expect(getRoomSize('sunbeam-plaza')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('club:abc')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('dungeon:sunken-crypt:x')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('home:u1')).toEqual({ width: WORLD_WIDTH, height: WORLD_HEIGHT });
    expect(getRoomSize('lantern-grove')).toEqual({ width: 2400, height: WORLD_HEIGHT });
    expect(getRoomSize('lantern-grove')).toBe(getRoomSize('lantern-grove'));
  });

  it('clamps to each room bounds', () => {
    expect(clampToWorld(5000, 5000).x).toBe(WORLD_WIDTH - WORLD_PADDING);
    expect(clampToWorld(5000, 5000, 'lantern-grove')).toEqual({
      x: 2400 - WORLD_PADDING,
      y: WORLD_HEIGHT - WORLD_PADDING,
    });
    expect(clampToWorld(1800, 300, 'lantern-grove')).toEqual({ x: 1800, y: 300 });
    expect(resolveCollisions(1800, 360, 16, 'lantern-grove')).toEqual({ x: 1800, y: 360 });
  });

  it('paths past x=1200 in the enlarged grove', () => {
    const from = { x: 600, y: 155 };
    const to = { x: 2240, y: 300 };
    const path = findPath('lantern-grove', from, to);
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual(resolveCollisions(to.x, to.y, 16, 'lantern-grove'));
    let prev = from;
    for (const pt of path) {
      expect(hasLineOfSight('lantern-grove', prev, pt)).toBe(true);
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
      ...(ROOM_ENEMY_SPAWNS['lantern-grove'] ?? []),
    ];
    expect(points.some((p) => p.x > WORLD_WIDTH)).toBe(true);
    for (const p of points) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(width);
      expect(p.y).toBeLessThan(height);
    }
  });
});
