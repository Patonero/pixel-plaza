import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { DUNGEON_DEFS, type DungeonRunState } from '../shared/combat.js';
import type { ServerMessage } from '../shared/protocol.js';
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

function gateCenter(arenaId: DungeonArenaId): { x: number; y: number } {
  const gate = DUNGEON_ROOM_DEFINITIONS[arenaId].arena!.exitGate;
  return { x: gate.x + gate.width / 2, y: gate.y + gate.height / 2 };
}

describe('dungeon arena swap', () => {
  it('walks one instance through 3 arenas, keeping players and dropping old enemies', () => {
    const sequence: DungeonArenaId[] = ['sunken-crypt', 'eclipse-sanctum', 'sunken-crypt'];
    const positions = [
      { connectionId: 'c1', userId: 'u1', username: 'A', x: 600, y: 160, facing: 'down' as const },
      { connectionId: 'c2', userId: 'u2', username: 'B', x: 620, y: 160, facing: 'down' as const },
    ];
    const sent: ServerMessage[] = [];
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', arenaSequence: sequence },
      getHumanPositions: () => positions,
      moveHuman: (connId, x, y) => {
        const p = positions.find((h) => h.connectionId === connId)!;
        p.x = x;
        p.y = y;
      },
      broadcast: (msg) => sent.push(msg),
      onEnemyDefeatedReward: () => {},
    });
    engine.addPlayer('c1', 'u1');
    engine.addPlayer('c2', 'u2');
    expect(resolveRoomTemplateId(KEY)).toBe('sunken-crypt');
    expect(getDungeonArena(KEY)?.gateLocked).toBe(false);

    // Earlier-arena leftovers that the swap must clear
    (engine as unknown as { spawnEnemy: (s: unknown, now: number) => void }).spawnEnemy(
      DUNGEON_DEFS['sunken-crypt'].encounterSpawns[0],
      0
    );
    expect(engine.getSnapshot(0).enemies.length).toBe(1);
    const hpBefore = engine.getSnapshot(0).players.find((p) => p.connectionId === 'c1')!.hp;

    const arenaMessages = () =>
      sent.flatMap((m) => (m.type === 'dungeon_state' ? [(m.dungeon as DungeonRunState).arenaId] : []));

    for (let i = 1; i < sequence.length; i++) {
      Object.assign(positions[0], gateCenter(sequence[i - 1]));
      engine.tick(33, 1_000 * i);
      expect(resolveRoomTemplateId(KEY)).toBe(sequence[i]);
      expect(arenaMessages().at(-1)).toBe(sequence[i]);
      const spawns = DUNGEON_ROOM_DEFINITIONS[sequence[i]].arena!.playerSpawns;
      expect(positions.map((p) => ({ x: p.x, y: p.y }))).toEqual([spawns[0], spawns[1]]);
    }

    const snap = engine.getSnapshot(5_000);
    expect(snap.enemies.length).toBe(0);
    expect(snap.players.length).toBe(2);
    expect(snap.players.find((p) => p.connectionId === 'c1')!.hp).toBe(hpBefore);

    // Last arena: standing in the gate goes nowhere
    Object.assign(positions[0], gateCenter('sunken-crypt'));
    engine.tick(33, 6_000);
    expect(arenaMessages().length).toBe(sequence.length - 1);
  });

  it('blocks movement through a locked exit gate only', () => {
    const gate = DUNGEON_ROOM_DEFINITIONS['sunken-crypt'].arena!.exitGate;
    const inside = { x: gate.x + gate.width / 2, y: gate.y + gate.height / 2 };
    setDungeonArena(KEY, 'sunken-crypt', true);
    const pushed = resolveCollisions(inside.x, inside.y, PLAYER_RADIUS, KEY);
    const insideGate =
      pushed.x > gate.x - PLAYER_RADIUS + 0.1 &&
      pushed.x < gate.x + gate.width + PLAYER_RADIUS - 0.1 &&
      pushed.y > gate.y - PLAYER_RADIUS + 0.1 &&
      pushed.y < gate.y + gate.height + PLAYER_RADIUS - 0.1;
    expect(insideGate).toBe(false);
    setDungeonArena(KEY, 'sunken-crypt', false);
    expect(resolveCollisions(inside.x, inside.y, PLAYER_RADIUS, KEY)).toEqual(inside);
  });
});
