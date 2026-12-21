import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_ABILITIES, minWindupMs } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:hazard-test';
afterEach(() => clearDungeonArena(KEY));

const moteWindup = () => {
  const ability = COMBAT_ABILITIES['mote-flare']!;
  return Math.max(minWindupMs(ability, COMBAT_TUNING.enemy.minTelegraphMs), ability.telegraphMs);
};

type Runtime = { hp: number; snareUntil: number; dodgeIframeUntil: number };

function setup() {
  const positions = [
    { connectionId: 'c1', userId: 'u1', username: 'In', x: 600, y: 400, facing: 'down' as const },
    { connectionId: 'c2', userId: 'u2', username: 'Out', x: 900, y: 200, facing: 'down' as const },
  ];
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-7K4M9P' },
    getHumanPositions: () => positions,
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const internals = engine as unknown as { players: Map<string, Runtime>; enemies: Map<string, unknown>; zones: unknown[] };
  // Keep the run's own waves out of the way: hazards are what is under test
  internals.enemies.clear();
  return { engine, inside: internals.players.get('c1')!, outside: internals.players.get('c2')!, internals };
}

describe('environment hazards (#157)', () => {
  it('a room telegraph resolves without a caster: hits players inside its shape, misses those outside', () => {
    const { engine, inside, outside } = setup();
    const [hpIn, hpOut] = [inside.hp, outside.hp];
    expect(engine.spawnEnvTelegraph('mote-flare', 600, 400, 0, 1_000)).toBe(true);
    engine.tick(33, 1_000 + moteWindup() - 1);
    expect(inside.hp).toBe(hpIn);
    engine.tick(33, 1_000 + moteWindup() + 1);
    expect(inside.hp).toBeLessThan(hpIn);
    expect(outside.hp).toBe(hpOut);
    expect(engine.spawnEnvTelegraph('no-such-ability', 0, 0, 0, 1_000)).toBe(false);
  });

  it('a room telegraph respects dodge i-frames', () => {
    const { engine, inside } = setup();
    const hp = inside.hp;
    const resolveAt = 1_000 + moteWindup() + 1;
    engine.spawnEnvTelegraph('mote-flare', 600, 400, 0, 1_000);
    inside.dodgeIframeUntil = resolveAt + 100;
    engine.tick(33, resolveAt);
    expect(inside.hp).toBe(hp);
  });

  it('a hazard pool damages and snares players inside every tick, and arena swap clears it', () => {
    const { engine, inside, outside, internals } = setup();
    const hz = COMBAT_TUNING.dungeonRun.hazards;
    const perTick = Math.max(1, Math.round(hz.poolDamagePerTick * COMBAT_TUNING.global.enemyDamageMult));
    const [hpIn, hpOut] = [inside.hp, outside.hp];
    engine.spawnHazardZone(600, 400, 60, hz.poolTickMs * 10, 1_000);
    engine.tick(33, 1_000);
    expect(inside.hp).toBe(hpIn - perTick);
    expect(inside.snareUntil).toBe(1_000 + hz.poolSnareMs);
    engine.tick(33, 1_000 + hz.poolTickMs);
    expect(inside.hp).toBe(hpIn - 2 * perTick);
    expect(outside.hp).toBe(hpOut);
    engine.swapArena('crypt-hall-a');
    expect(internals.zones).toHaveLength(0);
  });
});
