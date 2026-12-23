import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { PLAYER_RADIUS, clearDungeonArena, findBodyPath, findPath, getDungeonArena, hasWalkLine, nearestFreePoint } from '../shared/world.js';
import { jumpToKind } from './runHelpers.js';

// #331 enemy pathing: A* around walls at the enemy's radius, repath budget, stuck recovery
const KEY = 'dungeon:sunken-crypt:path-test';
const ROOM = 'crypt-hall-b';
afterEach(() => clearDungeonArena(KEY));

interface Enemy { id: string; x: number; y: number; hp: number; maxHp: number; aggroUntil: number; stunUntil: number; aiState: string; path: unknown[]; def: { radius: number } }
interface Internals {
  enemies: Map<string, Enemy>;
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
}

// crypt-hall-b: gallery-rubble-w is a 220x40 slab at (260, 320); north of it to south of it is a blocked straight line
const NORTH = { x: 370, y: 285 };
const SOUTH = { x: 370, y: 400 };

function setup(spawns: { id: string; enemyId: string; x: number; y: number }[]) {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: SOUTH.x, y: SOUTH.y, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-ROSTER' },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  jumpToKind(engine.dungeonRun!, 'combat', 1_000);
  expect(getDungeonArena(KEY)?.arenaId).toBe(ROOM);
  const internals = engine as unknown as Internals;
  internals.enemies.clear();
  for (const s of spawns) {
    internals.spawnEnemy({ spawnId: s.id, enemyId: s.enemyId, x: s.x, y: s.y }, 1_000);
    internals.enemies.get(s.id)!.aggroUntil = 60_000; // damage aggro: chase without sight
  }
  return { engine, pos, enemies: internals.enemies };
}


describe('enemy pathing (#331)', () => {
  it('walk grid: player paths are unchanged in shape and every hop is walkable', () => {
    expect(hasWalkLine(ROOM, NORTH, SOUTH)).toBe(false);
    const path = findPath(ROOM, NORTH, SOUTH);
    expect(path.length).toBeGreaterThan(1);
    let prev = NORTH;
    for (const wp of path) {
      expect(hasWalkLine(ROOM, prev, wp)).toBe(true);
      prev = wp;
    }
    expect(path.at(-1)).toEqual(SOUTH);
  });

  it('a large body plans with its own radius: every hop clears it', () => {
    for (const radius of [14, 25, 30]) {
      const path = findBodyPath(ROOM, NORTH, SOUTH, radius)!;
      expect(path.length).toBeGreaterThan(1);
      let prev = NORTH;
      for (const wp of path) {
        expect(hasWalkLine(ROOM, prev, wp, radius)).toBe(true);
        prev = wp;
      }
    }
    // Nothing fits a 200 px body: no path rather than a wedge
    expect(findBodyPath(ROOM, NORTH, SOUTH, 200)).toBeNull();
    expect(nearestFreePoint(ROOM, 370, 340, PLAYER_RADIUS)).not.toBeNull();
  });

  it('a skitter and a knight walk around the rubble to a player behind it', () => {
    const { engine, pos, enemies } = setup([
      { id: 'skitter', enemyId: 'crypt-skitter', x: NORTH.x, y: NORTH.y },
      { id: 'knight', enemyId: 'crypt-knight', x: NORTH.x + 40, y: NORTH.y - 20 },
    ]);
    const closest = new Map<string, number>();
    for (let now = 1_033; now < 7_000; now += 33) {
      engine.tick(33, now);
      for (const [id, e] of enemies) {
        if (id.startsWith('run-')) enemies.delete(id); // the arena roster spawns late; keep only the probes
        else closest.set(id, Math.min(closest.get(id) ?? Infinity, Math.hypot(e.x - pos.x, e.y - pos.y) - e.def.radius));
      }
    }
    expect(closest.get('skitter')).toBeLessThan(PLAYER_RADIUS + 25);
    expect(closest.get('knight')).toBeLessThan(PLAYER_RADIUS + 25);
  });

  it('soak: 20 mixed enemies chasing a circling player; none stays stuck past stuckSnapMs', () => {
    const kinds = ['crypt-skitter', 'crypt-knight', 'crypt-brute', 'crypt-shade', 'crypt-warden'];
    const spawns = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, enemyId: kinds[i % 5]!, x: 150 + (i % 5) * 220, y: 150 + Math.floor(i / 5) * 160 }));
    const { engine, pos, enemies } = setup(spawns);
    const anchor = new Map<string, { x: number; y: number; t: number }>();
    let worst = 0;
    for (let now = 1_033; now < 21_000; now += 33) {
      const a = (now / 6_000) * Math.PI * 2;
      pos.x = 600 + Math.cos(a) * 380;
      pos.y = 400 + Math.sin(a) * 250;
      for (const [id, e] of enemies) {
        if (id.startsWith('run-')) enemies.delete(id);
        e.aggroUntil = now + 5_000;
        e.hp = e.maxHp;
      }
      engine.tick(33, now);
      for (const e of enemies.values()) {
        const s = anchor.get(e.id) ?? { x: e.x, y: e.y, t: now };
        anchor.set(e.id, s);
        // Stuck = returning or following a path, yet not moving
        const moving = e.aiState === 'return' || (e.aiState === 'chase' && e.path.length > 0);
        if (!moving || e.stunUntil > now || Math.hypot(e.x - s.x, e.y - s.y) >= COMBAT_TUNING.enemy.stuckPx) {
          s.x = e.x;
          s.y = e.y;
          s.t = now;
        } else worst = Math.max(worst, now - s.t);
      }
    }
    expect(worst).toBeLessThanOrEqual(COMBAT_TUNING.enemy.stuckSnapMs + 100);
  });

  it('A* searches are capped per tick', () => {
    const spawns = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, enemyId: 'crypt-skitter', x: 280 + i * 20, y: NORTH.y }));
    const { engine, enemies } = setup(spawns);
    engine.tick(33, 1_033);
    const pathed = [...enemies.values()].filter((e) => e.path.length > 0).length;
    expect(pathed).toBeGreaterThan(0);
    expect(pathed).toBeLessThanOrEqual(COMBAT_TUNING.enemy.repathsPerTick);
  });
});
