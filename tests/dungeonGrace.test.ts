import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../server/auth.js';
import { RoomManager } from '../server/room.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { RUN_CADENCE } from '../shared/dungeons.js';
import { getRoomDefinition } from '../shared/world.js';

const USER: AuthUser = {
  id: 'discord-grace-1',
  username: 'Grace',
  provider: 'discord',
  discordAvatarUrl: null,
  avatarId: 'cosmo',
  avatarCustom: null,
  statusText: '',
  nameColor: 'amber',
} as AuthUser;

const T0 = 1_800_000_000_000;
const COMBAT_ROOM = RUN_CADENCE.indexOf('combat');

interface EngineInternals {
  players: Map<string, { hp: number; abilityCooldownEndsAt: Record<string, [number, number]> }>;
  enemies: Map<string, { stunUntil: number; alive: boolean }>;
}

function enterSoloRun(manager: RoomManager): { conn: string; instanceId: string } {
  const conn = manager.addPlayer(USER, () => {});
  const gate = getRoomDefinition('lantern-grove').props.find((p) => p.kind === 'dungeon_gate')!;
  manager.handleClientRawMessage(
    conn,
    JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: gate.x, spawnY: gate.y })
  );
  const instanceId = manager.enterDungeon(conn, 'sunken-crypt')!;
  expect(instanceId).toMatch(/^dungeon:sunken-crypt:/);
  return { conn, instanceId };
}

describe('dungeon empty-instance grace & reconnect (#123)', () => {
  let manager: RoomManager;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    manager = new RoomManager({ enableNpcLoop: false, isProduction: false });
  });
  afterEach(() => {
    manager.stopAll();
    vi.useRealTimers();
  });

  it('keeps a solo disconnect alive for the grace window, then deletes it', () => {
    const grace = COMBAT_TUNING.dungeonRun.emptyInstanceGraceMs;
    const { conn, instanceId } = enterSoloRun(manager);
    manager.removePlayer(conn);
    expect(manager.getRoom(instanceId).combat?.dungeonRun?.lifecycle).toBe('PAUSED_GRACE');

    manager.sweepDungeonGrace(T0 + grace - 1);
    expect(manager.hasRoom(instanceId)).toBe(true);
    manager.sweepDungeonGrace(T0 + grace);
    expect(manager.hasRoom(instanceId)).toBe(false);

    // The account mapping goes with the instance: a later login lands in the plaza
    const back = manager.addPlayer(USER, () => {});
    expect(manager.getRoom('sunbeam-plaza').getClient(back)).toBeTruthy();
  });

  it('reconnects into the same instance with HP, stats and timers restored', () => {
    const { conn, instanceId } = enterSoloRun(manager);
    const combat = manager.getRoom(instanceId).combat!;
    const run = combat.dungeonRun!;
    run.jumpToRoom(COMBAT_ROOM, T0);
    vi.setSystemTime(T0 + COMBAT_TUNING.dungeonRun.waveDelayMs);
    combat.tick(50, T0 + COMBAT_TUNING.dungeonRun.waveDelayMs);

    const internals = combat as unknown as EngineInternals;
    const now = Date.now();
    const self = internals.players.get(conn)!;
    self.hp = 40;
    self.abilityCooldownEndsAt['lantern-blade'][0] = now + 5_000;
    const enemy = [...internals.enemies.values()].find((e) => e.alive)!;
    enemy.stunUntil = now + 3_000;
    run.players.get(USER.id)!.stats.kills = 3;

    manager.removePlayer(conn);
    const pausedFor = 20_000;
    vi.setSystemTime(now + pausedFor);

    const back = manager.addPlayer(USER, () => {});
    const room = manager.getRoom(instanceId);
    expect(room.getClient(back)).toBeTruthy();
    expect(run.lifecycle).toBe('ACTIVE');
    expect(run.currentRoomIndex).toBe(COMBAT_ROOM);
    expect(combat.getPlayerVitals(back)?.hp).toBe(40);
    expect(run.players.get(USER.id)!.stats.kills).toBe(3);
    // N ms left before the pause is still N ms left after it
    const resumedAt = Date.now();
    expect(internals.players.get(back)!.abilityCooldownEndsAt['lantern-blade'][0] - resumedAt).toBe(5_000);
    expect(enemy.stunUntil - resumedAt).toBe(3_000);
  });

  it('survives tab replacement (cleanup before the new connection)', () => {
    const { conn, instanceId } = enterSoloRun(manager);
    manager.removePlayer(conn);
    const next = manager.addPlayer(USER, () => {});
    expect(manager.getRoom(instanceId).getClient(next)).toBeTruthy();
  });

  it('keeps the party binding during grace and drops it on delete', () => {
    const { conn, instanceId } = enterSoloRun(manager);
    const maps = manager as unknown as { partyDungeons: Map<string, string>; dungeonPartyIds: Map<string, string> };
    maps.partyDungeons.set('p1', instanceId);
    maps.dungeonPartyIds.set(instanceId, 'p1');
    manager.removePlayer(conn);
    expect(maps.partyDungeons.get('p1')).toBe(instanceId);
    manager.sweepDungeonGrace(T0 + COMBAT_TUNING.dungeonRun.emptyInstanceGraceMs);
    expect(maps.partyDungeons.has('p1')).toBe(false);
    expect(maps.dungeonPartyIds.has(instanceId)).toBe(false);
  });

  it('a voluntary leave ends the run and the next login lands outside', () => {
    const { conn, instanceId } = enterSoloRun(manager);
    expect(manager.leaveDungeon(conn)).toBe(true);
    expect(manager.hasRoom(instanceId)).toBe(false);
    manager.removePlayer(conn);
    const back = manager.addPlayer(USER, () => {});
    expect(manager.getRoom('sunbeam-plaza').getClient(back)).toBeTruthy();
  });
});
