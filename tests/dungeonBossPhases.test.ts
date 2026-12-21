import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_ABILITIES, DIFFICULTY_MODIFIERS, ENEMY_DEFS, ENV_CASTER_PREFIX } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { DUNGEON_ZONES, ENCOUNTERS } from '../shared/dungeons.js';
import { rowOf } from './runHelpers.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:phase-test';
afterEach(() => clearDungeonArena(KEY));

type Enemy = { id: string; alive: boolean; enemyId: string; hp: number; maxHp: number; phaseIndex: number };

function setup() {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 160, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-7K4M9P' },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const internals = engine as unknown as {
    enemies: Map<string, Enemy>;
    telegraphs: Array<{ casterId: string; abilityId: string; resolvesAt: number; damageMult?: number }>;
    players: Map<string, { hp: number }>;
    applyEnemyHit(enemy: Enemy, userId: string, connId: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
  };
  const hit = (enemy: Enemy, dmg: number, now: number) => internals.applyEnemyHit(enemy, 'u1', 'c1', 'lantern-blade', dmg, enemy.hp, 0, 0, 0, 0, false, now);
  return { engine, internals, hit };
}

describe('boss and elite phases (#160)', () => {
  it('every phase add wave is a defined encounter that every zone roster can stock', () => {
    for (const def of Object.values(ENEMY_DEFS)) {
      for (const phase of def.phases) {
        if (!phase.addWave) continue;
        const enc = ENCOUNTERS[phase.addWave];
        expect(enc, `${def.id} ${phase.addWave}`).toBeDefined();
        for (const zone of Object.values(DUNGEON_ZONES)) {
          for (const slot of enc!.waves.flat()) expect(zone.roster[slot.archetype].length, `${zone.id} ${slot.archetype}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('a boss phase spawns its adds and stays shielded until they die; the last phase drops room hazards', () => {
    const { engine, internals, hit } = setup();
    engine.dungeonRun!.jumpToRoom(rowOf('boss'), 1_000);
    engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
    const boss = [...internals.enemies.values()].find((e) => ENEMY_DEFS[e.enemyId]!.kind === 'boss')!;
    expect(boss).toBeDefined();
    const def = ENEMY_DEFS[boss.enemyId]!;
    const [p2, p3] = [def.phases[1]!, def.phases[2]!];
    let now = 5_000;

    // Cross into phase 2
    hit(boss, boss.hp - Math.floor(boss.maxHp * p2.hpPercentThreshold) + 1, now);
    expect(boss.phaseIndex).toBe(1);
    const adds = [...internals.enemies.values()].filter((e) => e !== boss && e.alive);
    const expected = ENCOUNTERS[p2.addWave!]!.waves.flat().reduce((n, s) => n + s.count, 0);
    expect(adds).toHaveLength(expected);
    expect(engine.getSnapshot().enemies.find((e) => e.id === boss.id)?.shielded).toBe(true);
    const shieldedHp = boss.hp;
    hit(boss, 50, (now += 100));
    expect(boss.hp).toBe(shieldedHp);

    for (const a of adds) a.alive = false;
    hit(boss, 50, (now += 100));
    expect(boss.hp).toBe(shieldedHp - 50);
    expect(engine.getSnapshot().enemies.find((e) => e.id === boss.id)?.shielded).toBeUndefined();

    // Phase 3: Surge first (#220), then a room hazard every interval
    hit(boss, boss.hp - Math.floor(boss.maxHp * p3.hpPercentThreshold) + 1, (now += 100));
    expect(boss.phaseIndex).toBe(2);
    const surging = boss as unknown as { surge: unknown };
    expect(surging.surge).not.toBeNull();
    for (let t = now; surging.surge && t < now + 30_000; t += 200) engine.tick(200, t);
    expect(surging.surge).toBeNull();
    now += 30_000;
    for (const e of internals.enemies.values()) if (e !== boss) e.alive = false;
    internals.telegraphs.length = 0;
    engine.tick(33, (now += COMBAT_TUNING.dungeonRun.roomEvents.bossHazardIntervalMs + 10));
    expect(internals.telegraphs.some((t) => t.casterId === `${ENV_CASTER_PREFIX}${p3.hazardAbilityId}`)).toBe(true);
  });

  it('a shielded phase fires Rally on its add timer, scaled by surviving adds, and stops once adds die (#217)', () => {
    const { engine, internals, hit } = setup();
    const timerMs = COMBAT_TUNING.dungeonRun.roomEvents.bossAddTimerMs;
    engine.dungeonRun!.jumpToRoom(rowOf('boss'), 1_000);
    engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
    const boss = [...internals.enemies.values()].find((e) => ENEMY_DEFS[e.enemyId]!.kind === 'boss')!;
    const p2 = ENEMY_DEFS[boss.enemyId]!.phases[1]!;
    let now = 5_000;
    hit(boss, boss.hp - Math.floor(boss.maxHp * p2.hpPercentThreshold) + 1, now);
    const adds = [...internals.enemies.values()].filter((e) => e !== boss && e.alive);
    expect(adds.length).toBeGreaterThan(1);
    adds[0]!.alive = false;
    const left = adds.length - 1;

    const rallies = () => internals.telegraphs.filter((t) => t.abilityId === 'boss-rally');
    engine.tick(33, now + timerMs - 50);
    expect(rallies()).toHaveLength(0);
    engine.tick(33, (now += timerMs));
    expect(rallies()).toHaveLength(1);
    const rally = rallies()[0]!;
    expect(rally.damageMult).toBe(left);

    // Resolve with nothing else in play: the hit is base damage x surviving adds
    for (const a of adds) a.alive = false;
    internals.telegraphs.splice(0, internals.telegraphs.length, rally);
    const player = internals.players.get('c1')!;
    const hpBefore = player.hp;
    engine.tick(33, (now = rally.resolvesAt));
    const base = COMBAT_ABILITIES['boss-rally']!.effects[0]!.amount * DIFFICULTY_MODIFIERS.normal.damageScale;
    const expected = Math.max(1, Math.round(Math.max(1, Math.round(base * left)) * COMBAT_TUNING.global.enemyDamageMult));
    expect(hpBefore - player.hp).toBe(expected);

    // Adds dead: no further Rally
    internals.telegraphs.length = 0;
    engine.tick(33, now + timerMs + 10);
    expect(rallies()).toHaveLength(0);
  });

  it('an elite at half HP calls its adds without a shield', () => {
    const { engine, internals, hit } = setup();
    engine.dungeonRun!.jumpToRoom(rowOf('elite'), 1_000);
    for (let t = 1_000; t < 60_000; t += 1_200) {
      engine.tick(1_200, t);
      for (const e of internals.enemies.values()) if (e.alive && ENEMY_DEFS[e.enemyId]!.kind !== 'miniboss') e.alive = false;
      if ([...internals.enemies.values()].some((e) => e.alive && ENEMY_DEFS[e.enemyId]!.kind === 'miniboss')) break;
    }
    const elite = [...internals.enemies.values()].find((e) => e.alive && ENEMY_DEFS[e.enemyId]!.kind === 'miniboss')!;
    expect(elite).toBeDefined();
    const before = [...internals.enemies.values()].filter((e) => e.alive).length;
    hit(elite, Math.ceil(elite.maxHp * 0.55), 70_000);
    expect(elite.phaseIndex).toBe(1);
    expect([...internals.enemies.values()].filter((e) => e.alive).length).toBeGreaterThan(before);
    const hp = elite.hp;
    hit(elite, 20, 70_100);
    expect(elite.hp).toBe(hp - 20);
  });
});
