import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING, getPoiseMax } from '../shared/combatTuning.js';
import { jumpToKind } from './runHelpers.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:exposed-test';
afterEach(() => clearDungeonArena(KEY));

type Enemy = { hp: number; maxHp: number; exposedUntil: Map<string, number> };
interface Internals {
  enemies: Map<string, Enemy>;
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
  applyEnemyHit(e: Enemy, uid: string, cid: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
}

function setup(enemyId: string) {
  const positions = ['c1', 'c2'].map((id, i) => ({ connectionId: id, userId: `u${i + 1}`, username: id, x: 600, y: 450 + i * 20, facing: 'down' as const }));
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-EXP001' },
    getHumanPositions: () => positions,
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  jumpToKind(engine.dungeonRun!, 'combat', 1_000);
  const internals = engine as unknown as Internals;
  internals.enemies.clear();
  internals.spawnEnemy({ spawnId: 'probe', enemyId, x: 660, y: 450 }, 1_000);
  const enemy = internals.enemies.get('probe')!;
  const hit = (cid: string, dmg: number, stagger: number, now: number) =>
    internals.applyEnemyHit(enemy, cid === 'c1' ? 'u1' : 'u2', cid, 'lantern-blade', dmg, 600, 450, 0, 0, stagger, false, now);
  return { engine, enemy, hit };
}

describe('Exposed (#219)', () => {
  it("the player who breaks an elite's poise deals bonus damage to it for the window; others do not", () => {
    const { engine, enemy, hit } = setup('crypt-knight');
    const e = COMBAT_TUNING.enemy;
    hit('c1', 1, getPoiseMax('miniboss'), 2_000);
    expect(enemy.exposedUntil.get('c1')).toBe(2_000 + e.exposedOnBreakMs);
    expect(engine.getSnapshot(2_050).enemies.find((x) => x.id === 'probe')?.exposed).toEqual({ c1: 2_000 + e.exposedOnBreakMs });

    const base = Math.round(40 * COMBAT_TUNING.global.playerDamageMult);
    let hp = enemy.hp;
    hit('c2', 40, 0, 2_100);
    expect(hp - enemy.hp).toBe(base);
    hp = enemy.hp;
    hit('c1', 40, 0, 2_200);
    expect(hp - enemy.hp).toBe(Math.round(40 * COMBAT_TUNING.global.playerDamageMult * (1 + e.exposedBonus)));

    // Window over: plain damage, and the snapshot drops the entry
    hp = enemy.hp;
    hit('c1', 40, 0, 2_000 + e.exposedOnBreakMs);
    expect(hp - enemy.hp).toBe(base);
    expect(engine.getSnapshot(2_000 + e.exposedOnBreakMs).enemies.find((x) => x.id === 'probe')?.exposed).toEqual({});
  });

  it('breaking a critter does not expose it', () => {
    const { enemy, hit } = setup('crypt-skitter');
    hit('c1', 1, getPoiseMax('critter'), 2_000);
    expect(enemy.exposedUntil.size).toBe(0);
  });
});
