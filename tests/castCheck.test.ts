import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_ABILITIES, ENEMY_DEFS, type ActiveTelegraphState } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { clearDungeonArena } from '../shared/world.js';
import { rowOf } from './runHelpers.js';

const KEY = 'dungeon:sunken-crypt:check-test';
afterEach(() => clearDungeonArena(KEY));
const C = COMBAT_TUNING.dungeonRun.castCheck;

type Enemy = {
  id: string; enemyId: string; hp: number; x: number; y: number; phaseIndex: number; patternIndex: number; nextCastAt: number; stunUntil: number;
  exposedUntil: Map<string, number>; castCheck: { tgId: string; target: number; poise: number } | null;
};

function setup(players = 1) {
  const positions = Array.from({ length: players }, (_, i) => ({
    connectionId: `c${i + 1}`, userId: `u${i + 1}`, username: `P${i + 1}`, x: 520 + i * 30, y: 300, facing: 'down' as const,
  }));
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-CHECK1' },
    getHumanPositions: () => positions,
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const internals = engine as unknown as {
    enemies: Map<string, Enemy>;
    players: Map<string, { hp: number }>;
    telegraphs: ActiveTelegraphState[];
    applyEnemyHit(e: Enemy, uid: string, cid: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
  };
  engine.dungeonRun!.jumpToRoom(rowOf('boss'), 1_000);
  engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
  const boss = [...internals.enemies.values()].find((e) => ENEMY_DEFS[e.enemyId]!.kind === 'boss')!;
  // Prime the boss to cast its stagger check next tick
  boss.patternIndex = ENEMY_DEFS[boss.enemyId]!.phases[0]!.pattern.indexOf('boss-crush');
  boss.nextCastAt = 0;
  const now = 5_000;
  engine.tick(33, now);
  const tg = internals.telegraphs.find((t) => t.abilityId === 'boss-crush')!;
  return { engine, internals, boss, tg, now };
}

describe('stagger check casts (#221)', () => {
  it('a breakable cast opens a check whose poise target scales with the party', () => {
    const solo = setup(1);
    expect(solo.tg).toBeDefined();
    expect(solo.boss.castCheck).toMatchObject({ tgId: solo.tg.id, target: C.poiseBase, poise: 0 });
    expect(solo.engine.getSnapshot(solo.now).enemies.find((e) => e.id === solo.boss.id)?.castCheck?.progress).toBe(0);
    clearDungeonArena(KEY);
    const duo = setup(2);
    expect(duo.boss.castCheck!.target).toBe(Math.round(C.poiseBase * (1 + C.poisePerExtra)));
  });

  it('enough poise cancels the cast, stuns the boss and exposes the breaker', () => {
    const { internals, boss, tg, now } = setup();
    internals.applyEnemyHit(boss, 'u1', 'c1', 'lantern-blade', 1, boss.x, boss.y, 0, 0, C.poiseBase - 1, false, now + 100);
    expect(boss.castCheck!.poise).toBe(C.poiseBase - 1);
    expect(internals.telegraphs.some((t) => t.id === tg.id)).toBe(true);
    internals.applyEnemyHit(boss, 'u1', 'c1', 'lantern-blade', 1, boss.x, boss.y, 0, 0, 1, false, now + 200);
    expect(boss.castCheck).toBeNull();
    expect(internals.telegraphs.some((t) => t.id === tg.id)).toBe(false);
    expect(boss.stunUntil).toBe(now + 200 + C.stunMs);
    expect(boss.exposedUntil.has('c1')).toBe(true);
  });

  it('an unbroken cast lands its hit and closes the check', () => {
    const { engine, internals, boss, tg } = setup();
    const player = internals.players.get('c1')!;
    const hp = player.hp;
    internals.telegraphs.splice(0, internals.telegraphs.length, tg);
    engine.tick(33, tg.resolvesAt);
    const amount = COMBAT_ABILITIES['boss-crush']!.effects[0]!.amount;
    expect(hp - player.hp).toBe(Math.max(1, Math.round(amount * COMBAT_TUNING.global.enemyDamageMult)));
    engine.tick(33, tg.resolvesAt + 33);
    expect(boss.castCheck).toBeNull();
  });
});
