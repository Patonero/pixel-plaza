import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { wipePayoutSunbeams } from '../server/dungeonRun.js';
import { DIFFICULTY_MODIFIERS, DUNGEON_DEFS } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { jumpToKind, rowOf } from './runHelpers.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, getRoomDefinition } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:survival-test';
const REST_ROOM = rowOf('rest');
const T = COMBAT_TUNING.dungeonRun;

afterEach(() => clearDungeonArena(KEY));

type Pos = { connectionId: string; userId: string; username: string; x: number; y: number; facing: 'down' };
interface Runtime {
  hp: number;
  maxHp: number;
  fainted: boolean;
  faintRecoverAt: number;
  invulnUntil: number;
  reviveTargetId: string | null;
}
interface Internals {
  players: Map<string, Runtime>;
  enemies: Map<string, { alive: boolean; x: number; y: number; vx: number; vy: number }>;
  applyDamageToPlayer(target: Runtime, pos: Pos, dmg: number, caster: undefined, now: number): boolean;
}

function setup(count: number, opts: { roomId?: string; dungeon?: boolean } = {}) {
  const positions: Pos[] = Array.from({ length: count }, (_, i) => ({
    connectionId: `c${i + 1}`,
    userId: `u${i + 1}`,
    username: `Hero${i + 1}`,
    x: 600 + i * 20,
    y: 450,
    facing: 'down',
  }));
  const wiped: Array<{ userIds: string[]; roomsCleared: number }> = [];
  const dungeon = opts.dungeon ?? true;
  const engine = new CombatEngine({
    roomId: dungeon ? KEY : (opts.roomId ?? 'lantern-grove'),
    dungeonConfig: dungeon ? { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-SURV01' } : undefined,
    getHumanPositions: () => positions,
    moveHuman: (connId, x, y) => Object.assign(positions.find((p) => p.connectionId === connId)!, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
    onDungeonWiped: (userIds, _d, _diff, roomsCleared) => wiped.push({ userIds, roomsCleared }),
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const internals = engine as unknown as Internals;
  const player = (id: string) => internals.players.get(id)!;
  const down = (id: string, now: number) =>
    internals.applyDamageToPlayer(player(id), positions.find((p) => p.connectionId === id)!, 99_999, undefined, now);
  return { engine, positions, internals, player, down, wiped, run: engine.dungeonRun };
}

const lives = (players: number) => T.sharedLives.normal.base + T.sharedLives.normal.perExtraPlayer * (players - 1);

describe('dungeon downed, revive, lives & wipe (#129)', () => {
  it('a channel revives at exactly reviveChannelMs and spends 1 life', () => {
    const { engine, player, down, run } = setup(2);
    run!.jumpToRoom(REST_ROOM, 0);
    expect(run!.livesRemaining).toBe(lives(2));
    down('c2', 100);
    expect(player('c2').fainted).toBe(true);
    expect(player('c2').faintRecoverAt).toBe(100 + T.downedBleedoutMs);
    expect(engine.isDowned('c2')).toBe(true);

    expect(engine.setReviveChannel('c1', 'c2', 200)).toBe(true);
    engine.tick(16, 200 + T.reviveChannelMs - 1);
    expect(player('c2').fainted).toBe(true);
    engine.tick(16, 200 + T.reviveChannelMs);
    expect(player('c2').fainted).toBe(false);
    expect(player('c2').hp).toBe(Math.round(player('c2').maxHp * T.reviveHpRatio));
    expect(run!.livesRemaining).toBe(lives(2) - 1);
    expect(run!.players.get('u1')!.stats.revives).toBe(1);
  });

  it('the channel breaks when the reviver leaves the radius', () => {
    const { engine, positions, player, down, run } = setup(2);
    run!.jumpToRoom(REST_ROOM, 0);
    down('c2', 100);
    engine.setReviveChannel('c1', 'c2', 200);
    positions[0]!.x = positions[1]!.x + T.reviveRadiusPx + 5;
    engine.tick(16, 300);
    expect(player('c1').reviveTargetId).toBeNull();
    engine.tick(16, 200 + T.reviveChannelMs);
    expect(player('c2').fainted).toBe(true);
    expect(run!.livesRemaining).toBe(lives(2));
  });

  it('bleedout auto-revives at the room entrance for a life; with no lives the player stays down', () => {
    const { engine, positions, player, down, run } = setup(3);
    run!.jumpToRoom(REST_ROOM, 0);
    down('c2', 100);
    engine.tick(16, 100 + T.downedBleedoutMs);
    expect(player('c2').fainted).toBe(false);
    const entrance = DUNGEON_ROOM_DEFINITIONS[run!.room.templateId].arena!.playerSpawns[0]!;
    expect(Math.hypot(positions[1]!.x - entrance.x, positions[1]!.y - entrance.y)).toBeLessThan(40);
    expect(run!.livesRemaining).toBe(lives(3) - 1);

    run!.livesRemaining = 0;
    down('c3', 1_000);
    engine.tick(16, 1_000 + T.downedBleedoutMs);
    expect(player('c3').fainted).toBe(true);
    expect(run!.lifecycle).toBe('ACTIVE');
  });

  it('a downed player with an empty lives pool stands up in the next room, free (#259)', () => {
    const { engine, positions, player, down, run } = setup(3);
    run!.jumpToRoom(REST_ROOM, 0);
    run!.livesRemaining = 0;
    down('c3', 1_000);
    engine.tick(16, 1_000 + T.downedBleedoutMs);
    expect(player('c3').fainted).toBe(true);
    player('c1').reviveTargetId = 'c3';

    const enterAt = 1_000 + T.downedBleedoutMs + 500;
    run!.jumpToRoom(REST_ROOM + 1, enterAt);
    const c3 = player('c3');
    expect(c3.fainted).toBe(false);
    expect(c3.hp).toBe(Math.max(1, Math.round(c3.maxHp * T.reviveHpRatio)));
    expect(c3.invulnUntil).toBe(enterAt + COMBAT_TUNING.global.reviveInvulnMs);
    expect(player('c1').reviveTargetId).toBeNull();
    expect(run!.livesRemaining).toBe(0);
    const spawns = DUNGEON_ROOM_DEFINITIONS[run!.room.templateId].arena!.playerSpawns;
    expect(spawns.some((s) => Math.hypot(positions[2]!.x - s.x, positions[2]!.y - s.y) < 1)).toBe(true);
  });

  it('solo Second Wind: heal, invulnerability, knockback pulse, 1 life', () => {
    const { engine, positions, internals, player, down, run } = setup(1);
    jumpToKind(run!, 'combat', 0);
    engine.tick(16, T.waveDelayMs);
    const enemy = [...internals.enemies.values()].find((e) => e.alive)!;
    enemy.x = positions[0]!.x + 40;
    enemy.y = positions[0]!.y;
    enemy.vx = 0;

    const now = T.waveDelayMs + 10;
    down('c1', now);
    const self = player('c1');
    expect(self.fainted).toBe(false);
    expect(self.hp).toBe(Math.round(self.maxHp * T.soloSecondWindHpRatio));
    expect(self.invulnUntil).toBe(now + T.soloSecondWindInvulnMs);
    expect(run!.livesRemaining).toBe(lives(1) - 1);
    expect(enemy.vx).toBeGreaterThan(0);

    const hp = self.hp;
    down('c1', now + 1);
    expect(self.hp).toBe(hp);
  });

  it('with 0 lives a wipe ends the run in DEFEAT and the payout matches the formula', () => {
    const { engine, down, run, wiped } = setup(1);
    jumpToKind(run!, 'combat', 0);
    run!.roomClearTimesMs.push(30_000, 0);
    run!.livesRemaining = 0;
    down('c1', 100);
    engine.tick(16, 116);
    expect(run!.lifecycle).toBe('SUMMARY');
    expect(run!.outcome).toBe('DEFEAT');
    expect(engine.getDungeonState()!.stageLabel).toBe('Defeat');
    expect(wiped).toEqual([{ userIds: ['u1'], roomsCleared: 2 }]);

    const base = Math.round(DUNGEON_DEFS['sunken-crypt'].clearSunbeams * DIFFICULTY_MODIFIERS.normal.rewardSunbeamsMult);
    expect(wipePayoutSunbeams('sunken-crypt', 'normal', 2)).toBe(Math.floor(base * 2 * T.wipePayoutRatioPerRoom));
    // Only once
    engine.tick(16, 200);
    expect(wiped.length).toBe(1);
  });

  it('party all down with a life left: the first to fall gets a Second Wind instead of a wipe (#200)', () => {
    const { engine, player, down, run, wiped } = setup(2);
    jumpToKind(run!, 'combat', 0);
    const start = run!.livesRemaining;
    expect(start).toBeGreaterThan(0);
    down('c1', 100);
    down('c2', 200);
    engine.tick(16, 216);
    expect(run!.lifecycle).toBe('ACTIVE');
    expect(run!.livesRemaining).toBe(start - 1);
    expect(player('c1').fainted).toBe(false);
    expect(player('c1').invulnUntil).toBe(216 + T.soloSecondWindInvulnMs);
    expect(player('c2').fainted).toBe(true);
    expect(wiped).toHaveLength(0);
  });

  it('party all down with 0 lives still wipes (#200)', () => {
    const { engine, down, run, wiped } = setup(2);
    jumpToKind(run!, 'combat', 0);
    run!.livesRemaining = 0;
    down('c1', 100);
    down('c2', 200);
    engine.tick(16, 216);
    expect(run!.outcome).toBe('DEFEAT');
    expect(wiped).toHaveLength(1);
  });

  it('overworld faint is unchanged: timed recovery and cheer revive still work', () => {
    const { engine, player, down } = setup(2, { dungeon: false });
    down('c2', 100);
    expect(player('c2').fainted).toBe(true);
    expect(player('c2').faintRecoverAt).toBe(100 + COMBAT_TUNING.global.faintRecoverMs);
    expect(engine.isDowned('c2')).toBe(false);
    expect(engine.cheerRevive('c1', 'c2', 200)).toBe(true);
    expect(player('c2').fainted).toBe(false);

    down('c1', 300);
    engine.tick(16, 300 + COMBAT_TUNING.global.faintRecoverMs);
    expect(player('c1').fainted).toBe(false);
    expect(player('c1').hp).toBe(player('c1').maxHp);
    expect(getRoomDefinition('lantern-grove').combatEnabled).toBe(true);
  });

  it('a revive grants reviveInvulnMs of immunity: channel, cheer and timed recovery (#258)', () => {
    const IMMUNE = COMBAT_TUNING.global.reviveInvulnMs;
    const { engine, player, down, run } = setup(2);
    run!.jumpToRoom(REST_ROOM, 0);
    down('c2', 100);
    engine.setReviveChannel('c1', 'c2', 200);
    const upAt = 200 + T.reviveChannelMs;
    engine.tick(16, upAt);
    const hp = player('c2').hp;
    expect(down('c2', upAt + IMMUNE - 1)).toBe(true);
    expect(player('c2')).toMatchObject({ hp, fainted: false });
    expect(engine.getSnapshot(upAt).players.find((p) => p.connectionId === 'c2')!.invulnUntil).toBe(upAt + IMMUNE);
    down('c2', upAt + IMMUNE);
    expect(player('c2').fainted).toBe(true);

    const world = setup(2, { dungeon: false });
    world.down('c2', 100);
    world.engine.cheerRevive('c1', 'c2', 200);
    world.down('c2', 200 + IMMUNE - 1);
    expect(world.player('c2').fainted).toBe(false);
    world.down('c1', 300);
    const recoverAt = 300 + COMBAT_TUNING.global.faintRecoverMs;
    world.engine.tick(16, recoverAt);
    world.down('c1', recoverAt + IMMUNE - 1);
    expect(world.player('c1').fainted).toBe(false);
  });

  it('a weapon hit on an enemy ends revive immunity (#258)', () => {
    const { engine, player, down, internals } = setup(2, { dungeon: false });
    down('c2', 100);
    engine.cheerRevive('c1', 'c2', 200);
    expect(player('c2').invulnUntil).toBeGreaterThan(300);
    const enemy = [...internals.enemies.values()][0]!;
    (internals as unknown as { applyEnemyHit(...a: unknown[]): void }).applyEnemyHit(enemy, 'u2', 'c2', 'lantern-blade', 1, enemy.x, enemy.y, 0, 0, 0, false, 300);
    expect(player('c2').invulnUntil).toBe(300);
  });

  it('overworld: a revive channel (hold E) completes at reviveChannelMs and costs no life; same account refused (#189)', () => {
    const { engine, player, down, positions } = setup(2, { dungeon: false });
    down('c2', 100);
    expect(engine.setReviveChannel('c1', 'c2', 200)).toBe(true);
    engine.tick(16, 200 + T.reviveChannelMs - 1);
    expect(player('c2').fainted).toBe(true);
    expect(engine.getSnapshot(300).players.find((p) => p.connectionId === 'c1')!.reviveTargetId).toBe('c2');
    engine.tick(16, 200 + T.reviveChannelMs);
    expect(player('c2').fainted).toBe(false);
    // Out of range breaks it
    down('c1', 9_000);
    positions[1]!.x = positions[0]!.x + T.reviveRadiusPx + 50;
    expect(engine.setReviveChannel('c2', 'c1', 9_100)).toBe(false);
    // A second tab of the same account cannot revive you
    (player('c2') as unknown as { userId: string }).userId = 'u1';
    positions[1]!.x = positions[0]!.x + 10;
    expect(engine.setReviveChannel('c2', 'c1', 9_200)).toBe(false);
  });

  it('cheer revive is refused inside a run', () => {
    const { engine, down, run } = setup(2);
    run!.jumpToRoom(REST_ROOM, 0);
    down('c2', 100);
    expect(engine.cheerRevive('c1', 'c2', 200)).toBe(false);
  });
});
