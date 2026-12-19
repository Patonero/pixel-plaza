import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { DUNGEON_DEFS } from '../shared/combat.js';
import { DUNGEON_ZONES, MAP_ROWS } from '../shared/dungeons.js';
import {
  DUNGEON_ROOM_DEFINITIONS,
  PLAYER_RADIUS,
  clearDungeonArena,
  getDungeonArena,
  resolveCollisions,
  resolveRoomTemplateId,
  setDungeonArena,
  type DungeonArenaId,
} from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:arena-test';

afterEach(() => clearDungeonArena(KEY));

describe('dungeon arena swap', () => {
  it('swaps one instance through 3 arenas, keeping players and dropping old enemies', () => {
    const sequence: DungeonArenaId[] = ['eclipse-sanctum', 'sunken-crypt', 'eclipse-sanctum'];
    const positions = [
      { connectionId: 'c1', userId: 'u1', username: 'A', x: 600, y: 160, facing: 'down' as const },
      { connectionId: 'c2', userId: 'u2', username: 'B', x: 620, y: 160, facing: 'down' as const },
    ];
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal' },
      getHumanPositions: () => positions,
      moveHuman: (connId, x, y) => {
        const p = positions.find((h) => h.connectionId === connId)!;
        p.x = x;
        p.y = y;
      },
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });
    engine.addPlayer('c1', 'u1');
    engine.addPlayer('c2', 'u2');
    expect(resolveRoomTemplateId(KEY)).toBe(DUNGEON_ZONES['sunken-crypt'].templates.intro[0]);

    // Earlier-arena leftovers that the swap must clear
    (engine as unknown as { spawnEnemy: (s: unknown, now: number) => void }).spawnEnemy(
      { spawnId: 'leftover', ...DUNGEON_DEFS['sunken-crypt'].bossSpawn },
      0
    );
    expect(engine.getSnapshot(0).enemies.length).toBe(1);
    const hpBefore = engine.getSnapshot(0).players.find((p) => p.connectionId === 'c1')!.hp;

    for (const arenaId of sequence) {
      engine.swapArena(arenaId);
      expect(resolveRoomTemplateId(KEY)).toBe(arenaId);
      expect(getDungeonArena(KEY)?.gateLocked).toBe(true);
      const spawns = DUNGEON_ROOM_DEFINITIONS[arenaId].arena!.playerSpawns;
      expect(positions.map((p) => ({ x: p.x, y: p.y }))).toEqual([spawns[0], spawns[1]]);
    }

    const snap = engine.getSnapshot(5_000);
    expect(snap.enemies.length).toBe(0);
    expect(snap.players.length).toBe(2);
    expect(snap.players.find((p) => p.connectionId === 'c1')!.hp).toBe(hpBefore);
  });

  it('syncs the node lighting so the client picks the act tint', () => {
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal' },
      getHumanPositions: () => [],
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });
    expect(getDungeonArena(KEY)!.lighting).toBe('act1');
    engine.dungeonRun!.jumpToRoom(MAP_ROWS.length - 1, 0);
    expect(getDungeonArena(KEY)!.lighting).toBe('boss');
  });

  it('blocks movement through a locked door, or one with no node behind it', () => {
    const gate = DUNGEON_ROOM_DEFINITIONS['sunken-crypt'].arena!.exitGates[0]!;
    const inside = { x: gate.x + gate.width / 2, y: gate.y + gate.height / 2 };
    setDungeonArena(KEY, 'sunken-crypt', true);
    const pushed = resolveCollisions(inside.x, inside.y, PLAYER_RADIUS, KEY);
    const insideGate =
      pushed.x > gate.x - PLAYER_RADIUS + 0.1 &&
      pushed.x < gate.x + gate.width + PLAYER_RADIUS - 0.1 &&
      pushed.y > gate.y - PLAYER_RADIUS + 0.1 &&
      pushed.y < gate.y + gate.height + PLAYER_RADIUS - 0.1;
    expect(insideGate).toBe(false);
    // Unlocked but no node behind the door: still a wall
    setDungeonArena(KEY, 'sunken-crypt', false);
    expect(resolveCollisions(inside.x, inside.y, PLAYER_RADIUS, KEY)).not.toEqual(inside);
    setDungeonArena(KEY, 'sunken-crypt', false, 'combat', 'act1', [], null, false, 0, [{ kind: 'combat', count: 0 }]);
    expect(resolveCollisions(inside.x, inside.y, PLAYER_RADIUS, KEY)).toEqual(inside);
  });
});
