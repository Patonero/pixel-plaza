import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING, applyTuningOverrides } from '../shared/combatTuning.js';
import { canSee } from '../shared/los.js';
import { clearDungeonArena, getDungeonArena } from '../shared/world.js';
import { jumpToKind } from './runHelpers.js';

// #317 server sight gate: enemies acquire what they see, chase a lost target for a while, show their wind-ups
const KEY = 'dungeon:sunken-crypt:sight-test';
afterEach(() => clearDungeonArena(KEY));

interface Enemy { id: string; x: number; y: number; aggroUntil: number; chaseConn: string | null; revealUntil: number; aiState: string }
interface Internals {
  enemies: Map<string, Enemy>;
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
}

// The CRYPT-ROSTER seed's first combat node is crypt-hall-b: gallery pillar at (600, 430)
function setup(px: number, py: number) {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: px, y: py, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-ROSTER' },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  jumpToKind(engine.dungeonRun!, 'combat', 1_000);
  expect(getDungeonArena(KEY)?.arenaId).toBe('crypt-hall-b');
  const internals = engine as unknown as Internals;
  internals.enemies.clear();
  internals.spawnEnemy({ spawnId: 'probe', enemyId: 'crypt-skitter', x: 600, y: 350 }, 1_000);
  return { engine, pos, enemy: internals.enemies.get('probe')! };
}

const run = (engine: CombatEngine, from: number, to: number) => {
  for (let now = from; now < to; now += 33) engine.tick(33, now);
};
const casting = (engine: CombatEngine) => engine.getSnapshot().telegraphs.some((t) => t.casterIsEnemy && t.casterId === 'probe');

describe('sight gate (#317)', () => {
  it('an enemy behind a pillar does not acquire; it does once the player steps into sight', () => {
    const { engine, pos, enemy } = setup(600, 520);
    expect(canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)).toBe(false);
    run(engine, 1_033, 4_000);
    expect(casting(engine)).toBe(false);
    expect(Math.hypot(enemy.x - 600, enemy.y - 350)).toBeLessThan(5);
    pos.x = 680;
    pos.y = 420;
    expect(canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)).toBe(true);
    run(engine, 4_000, 8_000);
    expect(enemy.chaseConn).toBe('c1');
  });

  it('the same layout with fog off acquires through the pillar (today\'s behaviour)', () => {
    applyTuningOverrides({ 'tuning.dungeonRun.visibility.enabledInDungeons': 0 });
    const { engine, enemy } = setup(600, 520);
    run(engine, 1_033, 4_000);
    expect(Math.hypot(enemy.x - 600, enemy.y - 350)).toBeGreaterThan(5);
  });

  it('a lost target is chased to its last seen spot, then searched for, then the enemy goes home (#333)', () => {
    const { engine, pos, enemy } = setup(680, 420);
    run(engine, 1_033, 1_500);
    expect(enemy.chaseConn).toBe('c1');
    // Hide far behind the pillar and out of the skitter's sight
    pos.x = 600;
    pos.y = 700;
    const hiddenAt = 1_500;
    run(engine, hiddenAt, hiddenAt + 300);
    if (!canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)) expect(enemy.chaseConn).toBe('c1');
    const { chaseLostGraceMs, searchMs } = COMBAT_TUNING.enemy;
    run(engine, hiddenAt + 300, hiddenAt + chaseLostGraceMs + 500);
    if (!canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)) expect(enemy).toMatchObject({ chaseConn: null, aiState: 'search' });
    run(engine, hiddenAt + chaseLostGraceMs + 500, hiddenAt + chaseLostGraceMs + searchMs + 1_000);
    if (!canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)) expect(['return', 'idle']).toContain(enemy.aiState);
  });

  it('a hit tells the enemy where you are: damage aggro acquires through walls', () => {
    const { engine, enemy } = setup(600, 520);
    enemy.aggroUntil = 60_000;
    run(engine, 1_033, 3_000);
    expect(Math.hypot(enemy.x - 600, enemy.y - 350)).toBeGreaterThan(5);
  });

  it('a wind-up reveals the caster for attackRevealMs', () => {
    const { engine, enemy } = setup(640, 400);
    let castAt = 0;
    for (let now = 1_033; now < 10_000 && !castAt; now += 33) {
      engine.tick(33, now);
      if (casting(engine)) castAt = now;
    }
    expect(castAt).toBeGreaterThan(0);
    // getSnapshot filters by wall-clock time, so read the engine field against the simulated clock
    expect(enemy.revealUntil).toBe(castAt + COMBAT_TUNING.dungeonRun.visibility.attackRevealMs);
  });
});
