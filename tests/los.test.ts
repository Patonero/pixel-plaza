import { afterEach, describe, expect, it } from 'vitest';
import { canSee, computeVisibilityPolygon, getSightSegments, hasSightLine } from '../shared/los.js';
import { mulberry32 } from '../shared/prng.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, getDungeonArena, syncDungeonArena } from '../shared/world.js';

// #313 shared sight geometry
const KEY = 'dungeon:sunken-crypt:los-test';
afterEach(() => clearDungeonArena(KEY));

const arena = (arenaId: string, roomState: 'LOCKED_COMBAT' | 'CLEARED', wallHitsLeft = 0) =>
  syncDungeonArena({
    instanceId: KEY, arenaId: arenaId as never, lifecycle: 'ACTIVE', roomState, roomKind: 'combat', lightingPreset: 'act1',
    wallHitsLeft, doors: [{ nodeId: 'a' }, { nodeId: 'b' }] as never,
  });

const rect = (x: number, y: number, w: number, h: number) => [x, y, x + w, y, x + w, y, x + w, y + h, x + w, y + h, x, y + h, x, y + h, x, y];
const segs = (...r: number[][]) => Float64Array.from(r.flat());

function insidePolygon(poly: Float64Array, count: number, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const xi = poly[2 * i]!, yi = poly[2 * i + 1]!, xj = poly[2 * j]!, yj = poly[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('hasSightLine (#313)', () => {
  const box = segs(rect(100, 100, 50, 50));
  it('blocks through a box and passes beside it', () => {
    expect(hasSightLine(box, 50, 125, 200, 125)).toBe(false);
    expect(hasSightLine(box, 50, 90, 200, 90)).toBe(true);
  });
  it('a ray along an edge (collinear) does not count as blocked', () => {
    expect(hasSightLine(segs([0, 0, 100, 0]), -10, 0, 200, 0)).toBe(true);
  });
  it('touching rects leave no gap at the shared corner', () => {
    const two = segs(rect(0, 0, 50, 50), rect(50, 50, 50, 50));
    expect(hasSightLine(two, 0, 100, 100, 0)).toBe(false);
  });
});

describe('computeVisibilityPolygon (#313)', () => {
  it('open room: polygon is the clip square', () => {
    const out = new Float64Array(256);
    const n = computeVisibilityPolygon(segs(rect(0, 0, 1000, 1000)), 500, 500, 100, out);
    expect(n).toBeGreaterThan(3);
    for (let i = 0; i < n; i++) {
      expect(Math.max(Math.abs(out[2 * i]! - 500), Math.abs(out[2 * i + 1]! - 500))).toBeCloseTo(100, 6);
    }
  });
  it('a box hides what is behind it', () => {
    const s = segs(rect(0, 0, 1000, 1000), rect(540, 480, 20, 40));
    const out = new Float64Array(512);
    const n = computeVisibilityPolygon(s, 500, 500, 200, out);
    expect(insidePolygon(out, n, 600, 500)).toBe(false);
    expect(insidePolygon(out, n, 400, 500)).toBe(true);
    expect(insidePolygon(out, n, 530, 500)).toBe(true);
  });
});

describe('room sight segments (#313)', () => {
  it('locked exit gates block sight; open doors do not', () => {
    const id = Object.keys(DUNGEON_ROOM_DEFINITIONS).find((k) => DUNGEON_ROOM_DEFINITIONS[k as never].arena?.exitGates.length)!;
    const gate = DUNGEON_ROOM_DEFINITIONS[id as never].arena!.exitGates[0]!;
    const inside = { x: gate.x - 40, y: gate.y + gate.height / 2 };
    const outside = { x: gate.x + gate.width / 2, y: inside.y }; // gate centre: behind the gate face while locked
    arena(id, 'LOCKED_COMBAT');
    expect(canSee(KEY, inside.x, inside.y, outside.x, outside.y)).toBe(false);
    arena(id, 'CLEARED');
    expect(getDungeonArena(KEY)?.gateLocked).toBe(false);
    expect(canSee(KEY, inside.x, inside.y, outside.x, outside.y)).toBe(true);
  });

  it('the cracked wall blocks sight until broken', () => {
    const id = Object.keys(DUNGEON_ROOM_DEFINITIONS).find((k) => DUNGEON_ROOM_DEFINITIONS[k as never].arena?.crackedWall)!;
    const { wall, loot } = DUNGEON_ROOM_DEFINITIONS[id as never].arena!.crackedWall!;
    const out = { x: wall.x + wall.width + 30, y: loot.y };
    arena(id, 'LOCKED_COMBAT', 3);
    expect(canSee(KEY, out.x, out.y, loot.x, loot.y)).toBe(false);
    arena(id, 'LOCKED_COMBAT', 0);
    expect(canSee(KEY, out.x, out.y, loot.x, loot.y)).toBe(true);
  });

  it('every arena: polygons at player spawns are sorted, bounded and agree with hasSightLine', () => {
    const rand = mulberry32(313);
    const out = new Float64Array(8192);
    const R = 410;
    let checked = 0;
    let mismatched = 0;
    for (const id of Object.keys(DUNGEON_ROOM_DEFINITIONS)) {
      const def = DUNGEON_ROOM_DEFINITIONS[id as never];
      if (!def.arena) continue;
      arena(id, 'LOCKED_COMBAT', 3);
      const s = getSightSegments(KEY);
      for (const p of def.arena.playerSpawns) {
        const n = computeVisibilityPolygon(s, p.x, p.y, R, out);
        expect(n * 2).toBeLessThanOrEqual(out.length);
        let prev = -Infinity;
        for (let i = 0; i < n; i++) {
          const a = Math.atan2(out[2 * i + 1]! - p.y, out[2 * i]! - p.x);
          expect(a).toBeGreaterThanOrEqual(prev - 1e-3);
          prev = a;
          expect(Math.max(Math.abs(out[2 * i]! - p.x), Math.abs(out[2 * i + 1]! - p.y))).toBeLessThanOrEqual(R + 1e-6);
        }
        for (let k = 0; k < 200; k++) {
          const x = p.x + (rand() * 2 - 1) * (R - 2);
          const y = p.y + (rand() * 2 - 1) * (R - 2);
          checked++;
          if (insidePolygon(out, n, x, y) !== hasSightLine(s, p.x, p.y, x, y)) mismatched++;
        }
      }
      clearDungeonArena(KEY);
    }
    expect(checked).toBeGreaterThan(1000);
    // Points within a hair of an edge can fall either way; a real bug shows as a large share
    expect(mismatched / checked).toBeLessThan(0.005);
  });

  it('polygon time in the biggest arena (logged, not asserted)', () => {
    const id = 'crypt-expanse';
    arena(id, 'LOCKED_COMBAT', 3);
    const s = getSightSegments(KEY);
    const out = new Float64Array(8192);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) computeVisibilityPolygon(s, 1200, 800 + (i % 7), 410, out);
    console.log(`[los] ${id}: ${s.length / 4} segments, ${((performance.now() - t0) / 200).toFixed(3)} ms per polygon`);
  });
});
