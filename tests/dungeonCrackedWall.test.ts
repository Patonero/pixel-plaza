import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon } from '../shared/dungeonGenerator.js';
import { mulberry32 } from '../shared/prng.js';
import {
  DUNGEON_ROOM_DEFINITIONS,
  PLAYER_RADIUS,
  clearDungeonArena,
  findPath,
  getDungeonArena,
  hasLineOfSight,
  resolveCollisions,
} from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:wall-test';
afterEach(() => clearDungeonArena(KEY));

const spec = (seed: string) => ({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt' as const, difficulty: 'normal' as const });

/** A seed and fight node whose arena has a Cracked Wall. */
function wallRoom(): { seed: string; nodeId: string } {
  for (let i = 0; i < 300; i++) {
    const seed = createDungeonSeed('sunken-crypt', mulberry32(i + 3));
    const node = generateDungeon(spec(seed)).nodes.find((n) => n.kind === 'combat' && DUNGEON_ROOM_DEFINITIONS[n.templateId].arena?.crackedWall);
    if (node) return { seed, nodeId: node.id };
  }
  throw new Error('no seed with a cracked wall room');
}

function setup() {
  const { seed, nodeId } = wallRoom();
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 160, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed },
    getHumanPositions: () => [pos],
    moveHuman: (_c, x, y) => {
      pos.x = x;
      pos.y = y;
    },
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  engine.dungeonRun!.jumpToNode(nodeId, 1_000);
  const arena = DUNGEON_ROOM_DEFINITIONS[getDungeonArena(KEY)!.arenaId].arena!;
  const internals = engine as unknown as { pickups: unknown[]; players: Map<string, { actionLockUntil: number }> };
  return { engine, pos, cw: arena.crackedWall!, internals };
}

/** Walks toward a point in small steps through the shared collision resolver. */
function walk(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } {
  let p = from;
  for (let i = 0; i < 80; i++) p = resolveCollisions(p.x + Math.sign(to.x - p.x) * 4, p.y + Math.sign(to.y - p.y) * 4, PLAYER_RADIUS, KEY);
  return p;
}

describe('Cracked Wall (#162)', () => {
  it('blocks movement, line of sight and pathing until broken; breaking drops loot once', () => {
    const { engine, pos, cw, internals } = setup();
    const t = COMBAT_TUNING.dungeonRun.crackedWall;
    expect(engine.getDungeonState()!.wallHitsLeft).toBe(t.hits);

    const outside = { x: cw.wall.x + cw.wall.width + 40, y: cw.loot.y };
    const far = { x: 200, y: 300 };
    expect(walk(outside, cw.loot).x).toBeGreaterThanOrEqual(cw.wall.x + cw.wall.width + PLAYER_RADIUS - 1);
    expect(hasLineOfSight(KEY, outside, cw.loot)).toBe(false);
    expect(findPath(KEY, far, cw.loot)).toHaveLength(1); // unreachable: A* falls back to the bare goal

    // An attack out of reach does nothing
    pos.x = 600;
    pos.y = 300;
    engine.attackPrimary('c1', 0, 300, 2_000);
    expect(engine.getDungeonState()!.wallHitsLeft).toBe(t.hits);

    pos.x = outside.x;
    pos.y = outside.y;
    const shards = engine.getDungeonState()!.emberShards;
    const points = engine.dungeonRun!.objectivePoints;
    const pickupsBefore = internals.pickups.length;
    let now = 3_000;
    for (let i = 0; i < t.hits + 2; i++) {
      internals.players.get('c1')!.actionLockUntil = 0;
      engine.attackPrimary('c1', cw.wall.x, cw.wall.y, (now += 1_000));
    }
    const state = engine.getDungeonState()!;
    expect(state.wallHitsLeft).toBe(0);
    expect(state.emberShards).toBe(shards + t.lootShards);
    // Secret found: objective points for the board (#165)
    expect(engine.dungeonRun!.objectivePoints).toBe(points + COMBAT_TUNING.dungeonRun.scoring.secretPoints);
    expect(internals.pickups.length).toBe(pickupsBefore + t.lootHearts);
    expect(getDungeonArena(KEY)!.wallHitsLeft).toBe(0);

    expect(hasLineOfSight(KEY, outside, cw.loot)).toBe(true);
    const path = findPath(KEY, far, cw.loot);
    expect(path.length).toBeGreaterThan(1);
    expect(Math.abs(walk(outside, cw.loot).x - cw.loot.x)).toBeLessThan(8);
  });

  it('no enemy zone overlaps an alcove', () => {
    for (const def of Object.values(DUNGEON_ROOM_DEFINITIONS)) {
      const cw = def.arena?.crackedWall;
      if (!cw) continue;
      for (const z of def.arena!.enemyZones) {
        const overlaps = z.x < cw.wall.x + cw.wall.width + 40 && z.y < cw.wall.y + cw.wall.height && z.y + z.height > cw.wall.y;
        expect(overlaps, `${def.id} enemy zone overlaps the alcove`).toBe(false);
      }
    }
  });
});
