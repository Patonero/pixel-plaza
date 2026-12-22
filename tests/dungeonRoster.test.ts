import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { ENEMY_ARCHETYPES, ENEMY_DEFS } from '../shared/combat.js';
import { DUNGEON_ZONES, ENCOUNTERS } from '../shared/dungeons.js';
import { jumpToKind } from './runHelpers.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:roster-test';
const ROSTER = DUNGEON_ZONES['sunken-crypt'].roster;
afterEach(() => clearDungeonArena(KEY));

interface Internals {
  enemies: Map<string, { id: string; alive: boolean; x: number; y: number }>;
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
  applyEnemyHit(e: unknown, uid: string, cid: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
}

describe('Crypt roster (#127)', () => {
  it('fills every archetype with defs of that archetype, and every crypt encounter can be built', () => {
    for (const archetype of ENEMY_ARCHETYPES) {
      expect(ROSTER[archetype].length, archetype).toBeGreaterThan(0);
      for (const id of ROSTER[archetype]) expect(ENEMY_DEFS[id]?.archetype, id).toBe(archetype);
    }
    for (const ids of Object.values(DUNGEON_ZONES['sunken-crypt'].encounters)) {
      for (const id of ids) {
        for (const wave of ENCOUNTERS[id]!.waves) for (const slot of wave) expect(ROSTER[slot.archetype].length).toBeGreaterThan(0);
      }
    }
  });

  // Every run roster enemy, both zones (#133 adds the Sanctum)
  const ALL_ROSTER = [...new Set(Object.values(DUNGEON_ZONES).flatMap((z) => Object.values(z.roster).flat()))];
  it.each(ALL_ROSTER)('%s spawns, telegraphs an attack and dies', (enemyId) => {
    // Clear of the crypt-hall-b gallery pillar at (600, 430): the sight gate (#317) needs a clear line
    const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: 600, y: 500, facing: 'down' as const };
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
    const internals = engine as unknown as Internals;
    internals.enemies.clear();
    internals.spawnEnemy({ spawnId: 'probe', enemyId, x: pos.x + 40, y: pos.y }, 1_000);
    const enemy = internals.enemies.get('probe')!;
    expect(engine.getSnapshot().enemies.find((e) => e.id === 'probe')?.maxHp).toBeGreaterThan(0);

    let telegraphed = false;
    for (let now = 1_016; now < 10_000 && !telegraphed; now += 16) {
      engine.tick(16, now);
      telegraphed = engine.getSnapshot().telegraphs.some((t) => t.casterIsEnemy && t.casterId === 'probe');
    }
    expect(telegraphed).toBe(true);

    internals.applyEnemyHit(enemy, 'u1', 'c1', 'lantern-blade', 1e6, pos.x, pos.y, 0, 0, 0, false, 10_000);
    expect(enemy.alive).toBe(false);
  });
});
