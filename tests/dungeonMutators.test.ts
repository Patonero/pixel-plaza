import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { planRoomWaves } from '../server/dungeonRun.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon, getNode } from '../shared/dungeonGenerator.js';
import { TWIST_MUTATOR_IDS, type TwistMutatorId } from '../shared/dungeons.js';
import { mulberry32 } from '../shared/prng.js';
import { clearDungeonArena, getDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:mutator-test';
afterEach(() => clearDungeonArena(KEY));

const spec = (seed: string) => ({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt' as const, difficulty: 'normal' as const });
const SEEDS = Array.from({ length: 300 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 11)));

function seedWith(mutator: TwistMutatorId): string {
  const seed = SEEDS.find((s) => generateDungeon(spec(s)).nodes.some((n) => n.mutatorId === mutator));
  if (!seed) throw new Error(`no seed rolls ${mutator}`);
  return seed;
}

type Enemy = { alive: boolean; speedMult: number; x: number; y: number; hp: number };

function setup(mutator: TwistMutatorId) {
  const seed = seedWith(mutator);
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 160, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const twist = engine.dungeonRun!.generated.nodes.find((n) => n.mutatorId === mutator)!;
  engine.dungeonRun!.jumpToNode(twist.id, 1_000);
  const internals = engine as unknown as {
    enemies: Map<string, Enemy>;
    zones: Array<{ abilityId: string; x: number; y: number }>;
    handleEnemyDefeated(enemy: Enemy, now: number): void;
  };
  return { engine, seed, twist, internals, state: () => engine.getDungeonState()! };
}

describe('twist mutators (#161)', () => {
  it('every mutator can roll', () => {
    const seen = new Set(SEEDS.flatMap((s) => generateDungeon(spec(s)).nodes.map((n) => n.mutatorId)));
    for (const id of TWIST_MUTATOR_IDS) expect(seen.has(id), id).toBe(true);
  });

  it('Hasted: twist spawns move faster', () => {
    const { engine, internals, state } = setup('hasted-elites');
    expect(state().mutator).toBe('hasted-elites');
    engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
    expect(internals.enemies.size).toBeGreaterThan(0);
    for (const e of internals.enemies.values()) expect(e.speedMult).toBe(COMBAT_TUNING.dungeonRun.hastedSpeedMult);
  });

  it('Frenzy: the first wave comes at the faster delay, and the room drops its last wave', () => {
    const { engine, seed, twist, internals } = setup('frenzy');
    const delay = COMBAT_TUNING.dungeonRun.waveDelayMs * COMBAT_TUNING.dungeonRun.mutators.frenzyWaveDelayMult;
    engine.tick(0, 1_000 + delay);
    expect(internals.enemies.size).toBeGreaterThan(0);
    const g = generateDungeon(spec(seed));
    const planned = planRoomWaves(g, getNode(g, twist.id)).length;
    const run = engine.dungeonRun as unknown as { waves: unknown[] };
    expect(run.waves.length).toBe(Math.max(1, planned - 1));
  });

  it('Volatile: a kill leaves a hazard pool where the enemy died', () => {
    const { engine, internals } = setup('volatile');
    engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
    const enemy = [...internals.enemies.values()][0]!;
    internals.handleEnemyDefeated(enemy, 5_000);
    expect(internals.zones.some((z) => z.abilityId === 'hazard-pool' && z.x === enemy.x && z.y === enemy.y)).toBe(true);
  });

  it('Blackout: the arena slot tells the client to darken the room while it is locked', () => {
    const { engine, state } = setup('blackout');
    engine.tick(0, 1_000);
    expect(state().mutator).toBe('blackout');
    expect(getDungeonArena(KEY)?.blackout).toBe(true);
  });
});
