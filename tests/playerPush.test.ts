import { describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { PlazaRoom } from '../server/room.js';
import { COMBAT_ABILITIES, type AbilityDef } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import type { ServerMessage } from '../shared/protocol.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, getRoomDefinition, getRoomSize, resolveCollisions } from '../shared/world.js';
import { openSpot } from './mapRefs.js';

const ROOM = 'lantern-grove';
const CLEAVE = COMBAT_ABILITIES['brute-cleave']!;
const PUSH = CLEAVE.knockback!;

type Player = { hp: number; fainted: boolean; shieldActive: boolean; shieldHp: number; dodgeIframeUntil: number; pushImmuneUntil: number };

function setup() {
  // Open floor with room for the longest push in these tests
  const spawn = openSpot(ROOM, 200);
  const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: spawn.x, y: spawn.y, facing: 'down' as const };
  const pushes: Array<{ x: number; y: number; durMs: number }> = [];
  const engine = new CombatEngine({
    roomId: ROOM,
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    pushHuman: (_c, x, y, durMs) => {
      pushes.push({ x, y, durMs });
      pos.x = x;
      pos.y = y;
    },
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const internals = engine as unknown as {
    players: Map<string, Player>;
    enemies: Map<string, unknown>;
    telegraphs: Array<{ abilityId: string; resolvesAt: number }>;
    spawnEnvTelegraph(id: string, x: number, y: number, aim: number, now: number): void;
    pushPlayer(t: Player, p: typeof pos, a: AbilityDef, ox: number, oy: number, aim: number, mult: number, now: number): void;
  };
  internals.enemies.clear();
  const player = internals.players.get('c1')!;
  // Cleave from 40px left of the player, aimed right: push is +x
  const cleave = (now: number) => {
    internals.telegraphs.length = 0;
    internals.spawnEnvTelegraph('brute-cleave', pos.x - 40, pos.y, 0, now);
    const tg = internals.telegraphs.find((t) => t.abilityId === 'brute-cleave')!;
    // Resolve at `now` so tests control the clock against the immunity window
    tg.resolvesAt = now;
    engine.tick(33, now);
    return now;
  };
  return { engine, internals, player, pos, pushes, cleave };
}

describe('enemy push on players (#223)', () => {
  it('a push cast slides the hit player away from the caster, then grants push immunity', () => {
    const { player, pos, pushes, cleave } = setup();
    const x0 = pos.x;
    const hp = player.hp;
    const t = cleave(10_000);
    expect(player.hp).toBeLessThan(hp);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.durMs).toBe(COMBAT_TUNING.push.durMs);
    expect(pos.x - x0).toBeCloseTo(PUSH, 0);
    expect(player.pushImmuneUntil).toBe(t + COMBAT_TUNING.push.immuneMs);
    cleave(t + 100);
    expect(pushes).toHaveLength(1);
  });

  it('dodge i-frames negate the push; a raised shield halves it', () => {
    const a = setup();
    a.player.dodgeIframeUntil = Number.MAX_SAFE_INTEGER;
    a.cleave(10_000);
    expect(a.pushes).toHaveLength(0);
    const b = setup();
    b.player.shieldActive = true;
    b.player.shieldHp = 999;
    const x0 = b.pos.x;
    b.cleave(10_000);
    expect(b.pos.x - x0).toBeCloseTo(PUSH * COMBAT_TUNING.push.shieldMult, 0);
  });

  it('never pushes the downed, stops at walls, and a pull never passes the origin', () => {
    const { internals, player, pos, pushes } = setup();
    player.fainted = true;
    internals.pushPlayer(player, pos, CLEAVE, pos.x - 40, pos.y, 0, 1, 1_000);
    expect(pushes).toHaveLength(0);
    player.fainted = false;
    internals.pushPlayer(player, pos, { ...CLEAVE, knockback: 50_000 }, pos.x - 40, pos.y, 0, 1, 1_000);
    expect(pushes).toHaveLength(1);
    const end = resolveCollisions(pos.x, pos.y, 14, ROOM);
    expect(Math.hypot(end.x - pos.x, end.y - pos.y)).toBeLessThan(1);
    expect(pos.x).toBeLessThan(getRoomSize(ROOM).width);
    player.pushImmuneUntil = 0;
    const ox = pos.x - 60;
    internals.pushPlayer(player, pos, { ...CLEAVE, knockback: -500 }, ox, pos.y, 0, 1, 2_000);
    expect(pos.x).toBeGreaterThan(ox);
  });

  it('the room drops moves sent before the client acked its push', () => {
    const room = new PlazaRoom({ roomId: ROOM, enableNpcLoop: false });
    const inbox: ServerMessage[] = [];
    const id = room.addPlayer({ id: 'u1', username: 'P1' } as never, (m) => inbox.push(m), { spawn: { x: 600, y: 500 } });
    const combat = room.combat as unknown as { pushHuman(c: string, x: number, y: number, d: number): void };
    combat.pushHuman(id, 700, 500, 250);
    const pushed = inbox.find((m) => m.type === 'player_pushed');
    expect(pushed).toMatchObject({ x: 700, y: 500, durMs: 250, seq: 1 });
    room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x: 610, y: 500, facing: 'left' }));
    expect(room.getClient(id)!.player.x).toBe(700);
    room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x: 705, y: 500, facing: 'right', pushAck: 1 }));
    expect(room.getClient(id)!.player.x).toBe(705);
  });

  it('an arena swap places players with a 0 ms push, so moves sent before it are dropped', () => {
    const key = 'dungeon:sunken-crypt:push-test';
    const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: 900, y: 300, facing: 'down' as const };
    const pushes: Array<{ x: number; y: number; durMs: number }> = [];
    let moved = false;
    const engine = new CombatEngine({
      roomId: key,
      dungeonConfig: { instanceId: key, dungeonId: 'sunken-crypt', difficulty: 'normal' },
      getHumanPositions: () => [pos],
      moveHuman: () => { moved = true; },
      pushHuman: (_c, x, y, durMs) => pushes.push({ x, y, durMs }),
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });
    engine.addPlayer('c1', 'u1');
    try {
      engine.swapArena('eclipse-sanctum');
      expect(moved).toBe(false);
      expect(pushes).toEqual([{ ...DUNGEON_ROOM_DEFINITIONS['eclipse-sanctum'].arena!.playerSpawns[0]!, durMs: 0 }]);
    } finally {
      clearDungeonArena(key);
    }
  });
});
