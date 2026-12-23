import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { canSee } from '../shared/los.js';
import { clearDungeonArena, getDungeonArena } from '../shared/world.js';
import { jumpToKind } from './runHelpers.js';

// #334 ranged spacing: shades and hexers hold a range band and step out of cover to shoot
const KEY = 'dungeon:sunken-crypt:spacing-test';
afterEach(() => clearDungeonArena(KEY));

interface Enemy { id: string; x: number; y: number; aggroUntil: number; aiState: string; stunUntil: number }
interface Internals {
  enemies: Map<string, Enemy>;
  telegraphs: { casterId: string }[];
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
}

function setup(enemyId: string, ex: number, ey: number, px: number, py: number) {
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
  internals.spawnEnemy({ spawnId: 'probe', enemyId, x: ex, y: ey }, 1_000);
  const enemy = internals.enemies.get('probe')!;
  enemy.aggroUntil = 60_000; // engaged without the alert pause or the sight gate
  enemy.aiState = 'chase';
  return { engine, internals, pos, enemy };
}

/** Ticks, keeping the player alive and the arena roster out; calls each(now) after every tick. */
function run(engine: CombatEngine, internals: Internals, from: number, to: number, each?: (now: number) => void) {
  for (let now = from; now < to; now += 33) {
    for (const id of internals.enemies.keys()) if (id !== 'probe') internals.enemies.delete(id);
    const p = (engine as unknown as { players: Map<string, { hp: number; maxHp: number; fainted: boolean }> }).players.get('c1')!;
    p.hp = p.maxHp;
    p.fainted = false;
    engine.tick(33, now);
    each?.(now);
  }
}

describe('ranged spacing (#334)', () => {
  it('a shade backs off a player standing on it, into the range band, without entering walls', () => {
    const { engine, internals, pos, enemy } = setup('crypt-shade', 1_000, 220, 1_030, 220);
    run(engine, internals, 1_033, 5_000);
    const d = Math.hypot(enemy.x - pos.x, enemy.y - pos.y);
    expect(d).toBeGreaterThan(COMBAT_TUNING.enemy.rangedMinPx - 10);
    expect(d).toBeLessThan(COMBAT_TUNING.enemy.rangedMaxPx + 40);
  });

  it('a hexer behind the rubble steps out to a spot with sight, and never casts without it', () => {
    // gallery-rubble-w (260..480, 320..360) between the hexer and the player
    const { engine, internals, pos, enemy } = setup('crypt-hexer', 370, 285, 370, 420);
    expect(canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)).toBe(false);
    let casts = 0;
    let blind = 0;
    let before = 0;
    run(engine, internals, 1_033, 7_000, () => {
      const now = internals.telegraphs.filter((t) => t.casterId === 'probe').length;
      if (now > before) {
        casts += 1;
        if (!canSee(KEY, enemy.x, enemy.y, pos.x, pos.y)) blind += 1;
      }
      before = now;
    });
    expect(casts).toBeGreaterThan(0);
    expect(blind).toBe(0);
  });
});
