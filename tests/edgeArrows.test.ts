import { afterEach, describe, expect, it } from 'vitest';
import { computeEdgeArrow } from '../client/world/drawEdgeArrows.js';
import { isPointVisible } from '../client/world/drawLighting.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { getHeldLightBonusPx } from '../shared/economy.js';
import { MapFile, MapObjectSchema, toRoomDefinition } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';
import { clearDungeonArena, syncDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:lantern-test';
afterEach(() => clearDungeonArena(KEY));

describe('carried light bonus (#318)', () => {
  it('returns 65 for lantern, 40 for sparkler, and 0 otherwise', () => {
    expect(getHeldLightBonusPx('lantern')).toBe(65);
    expect(getHeldLightBonusPx('sparkler')).toBe(40);
    expect(getHeldLightBonusPx('cocoa')).toBe(0);
    expect(getHeldLightBonusPx('book')).toBe(0);
    expect(getHeldLightBonusPx(null)).toBe(0);
    expect(getHeldLightBonusPx(undefined)).toBe(0);
  });

  it('extends viewer fog vision radius when viewerBonuses are passed to isPointVisible', () => {
    syncDungeonArena({
      instanceId: KEY,
      arenaId: 'crypt-intro',
      lifecycle: 'ACTIVE',
      roomState: 'LOCKED_COMBAT',
      roomKind: 'combat',
      lightingPreset: 'act1',
    });
    const r = COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx;
    const viewer = [300, 300, 0];
    const targetX = 300 + r + 35;
    expect(isPointVisible(KEY, targetX, 300, viewer)).toBe(false);
    expect(isPointVisible(KEY, targetX, 300, viewer, [getHeldLightBonusPx('lantern')])).toBe(true);
    expect(isPointVisible(KEY, targetX, 300, viewer, [getHeldLightBonusPx('sparkler')])).toBe(true);
    expect(isPointVisible(KEY, 300 + r + 55, 300, viewer, [getHeldLightBonusPx('sparkler')])).toBe(false);
    expect(isPointVisible(KEY, 300 + r + 55, 300, viewer, [getHeldLightBonusPx('lantern')])).toBe(true);
  });
});

describe('computeEdgeArrow (#318)', () => {
  const vx = 100;
  const vy = 50;
  const vw = 800;
  const vh = 600;
  const margin = 28;

  it('returns null when the enemy is inside the viewport', () => {
    expect(computeEdgeArrow(500, 350, vx, vy, vw, vh, margin)).toBeNull();
    expect(computeEdgeArrow(vx, vy, vx, vy, vw, vh, margin)).toBeNull();
    expect(computeEdgeArrow(vx + vw, vy + vh, vx, vy, vw, vh, margin)).toBeNull();
  });

  it('clamps off-screen cardinal directions to the inset viewport edge with accurate angle', () => {
    const north = computeEdgeArrow(500, -100, vx, vy, vw, vh, margin)!;
    expect(north).not.toBeNull();
    expect(north.x).toBeCloseTo(500);
    expect(north.y).toBeCloseTo(vy + margin);
    expect(north.angle).toBeCloseTo(-Math.PI / 2);
    expect(north.dist).toBeCloseTo(450);

    const south = computeEdgeArrow(500, 800, vx, vy, vw, vh, margin)!;
    expect(south.x).toBeCloseTo(500);
    expect(south.y).toBeCloseTo(vy + vh - margin);
    expect(south.angle).toBeCloseTo(Math.PI / 2);

    const east = computeEdgeArrow(1200, 350, vx, vy, vw, vh, margin)!;
    expect(east.x).toBeCloseTo(vx + vw - margin);
    expect(east.y).toBeCloseTo(350);
    expect(east.angle).toBeCloseTo(0);

    const west = computeEdgeArrow(-200, 350, vx, vy, vw, vh, margin)!;
    expect(west.x).toBeCloseTo(vx + margin);
    expect(west.y).toBeCloseTo(350);
    expect(Math.abs(west.angle)).toBeCloseTo(Math.PI);
  });

  it('clamps off-screen diagonal targets inside the inset box', () => {
    const ne = computeEdgeArrow(1500, -500, vx, vy, vw, vh, margin)!;
    expect(ne.x).toBeGreaterThanOrEqual(vx + margin - 1e-6);
    expect(ne.x).toBeLessThanOrEqual(vx + vw - margin + 1e-6);
    expect(ne.y).toBeGreaterThanOrEqual(vy + margin - 1e-6);
    expect(ne.y).toBeLessThanOrEqual(vy + vh - margin + 1e-6);
    expect(ne.angle).toBeCloseTo(Math.atan2(-500 - 350, 1500 - 500));
  });
});

describe('map light color, intensity & flicker schema (#318)', () => {
  it('accepts valid color, intensity, and flicker and forwards them into ArenaLight', () => {
    const parsed = MapObjectSchema.parse({
      id: 'brazier-1',
      kind: 'light',
      x: 420,
      y: 260,
      radiusPx: 200,
      color: '#ff9d3b',
      intensity: 1.4,
      flicker: true,
    });
    expect(parsed.kind).toBe('light');

    const crypt = MapFile.parse(ROOM_MAPS.find((m) => m.id === 'crypt-hall-b'));
    const def = toRoomDefinition(MapFile.parse({ ...crypt, objects: [...crypt.objects, parsed] }));
    expect(def.arena?.lights?.at(-1)).toEqual({
      id: 'brazier-1',
      x: 420,
      y: 260,
      radiusPx: 200,
      color: '#ff9d3b',
      intensity: 1.4,
      flicker: true,
    });
  });

  it('rejects invalid hex color or out-of-range intensity', () => {
    expect(
      MapObjectSchema.safeParse({ id: 'bad-color', kind: 'light', x: 10, y: 10, color: 'orange' }).success
    ).toBe(false);
    expect(
      MapObjectSchema.safeParse({ id: 'short-hex', kind: 'light', x: 10, y: 10, color: '#fff' }).success
    ).toBe(false);
    expect(
      MapObjectSchema.safeParse({ id: 'low-int', kind: 'light', x: 10, y: 10, intensity: 0.1 }).success
    ).toBe(false);
    expect(
      MapObjectSchema.safeParse({ id: 'high-int', kind: 'light', x: 10, y: 10, intensity: 2.5 }).success
    ).toBe(false);
  });
});
