import { afterEach, describe, expect, it } from 'vitest';
import { hiddenEnemies, hiddenPickups, updateHiddenEntities } from '../client/world/enemyVisibility.js';
import type { CombatSnapshotState } from '../shared/combat.js';
import { applyTuningOverrides } from '../shared/combatTuning.js';
import { clearDungeonArena, syncDungeonArena } from '../shared/world.js';

// #316 hide what the party cannot see
const KEY = 'dungeon:sunken-crypt:hide-test';
afterEach(() => clearDungeonArena(KEY));
const room = () => syncDungeonArena({ instanceId: KEY, arenaId: 'crypt-intro' as never, lifecycle: 'ACTIVE', roomState: 'LOCKED_COMBAT', roomKind: 'combat', lightingPreset: 'act1' });

const enemy = (id: string, x: number, y: number, extra: object = {}) => ({ id, x, y, alive: true, radius: 16, ...extra });
const snap = (enemies: object[], pickups: object[] = []) => ({ enemies, pickups }) as unknown as CombatSnapshotState;
// Viewer just above the crypt-intro west pillar at (420, 420)
const viewer = [420, 300, 0];

describe('hidden entities (#316)', () => {
  it('hides an enemy behind a pillar, shows one in sight', () => {
    room();
    updateHiddenEntities(KEY, snap([enemy('behind', 420, 520), enemy('open', 520, 420)]), viewer, 1000);
    expect([...hiddenEnemies]).toEqual(['behind']);
  });

  it('a wind-up reveal shows a hidden enemy until revealUntil', () => {
    room();
    updateHiddenEntities(KEY, snap([enemy('behind', 420, 520, { revealUntil: 1500 })]), viewer, 1000);
    expect(hiddenEnemies.size).toBe(0);
    updateHiddenEntities(KEY, snap([enemy('behind', 420, 520, { revealUntil: 1500 })]), viewer, 1600);
    expect(hiddenEnemies.has('behind')).toBe(true);
  });

  it('pickups show through fog unless the knob hides them', () => {
    room();
    const pk = [{ id: 'p1', x: 420, y: 520 }];
    updateHiddenEntities(KEY, snap([], pk), viewer, 1000);
    expect(hiddenPickups.size).toBe(0);
    applyTuningOverrides({ 'tuning.dungeonRun.visibility.pickupsVisible': 0 });
    updateHiddenEntities(KEY, snap([], pk), viewer, 1000);
    expect(hiddenPickups.has('p1')).toBe(true);
  });

  it('nothing is hidden without fog', () => {
    updateHiddenEntities('lantern-grove', snap([enemy('far', 2000, 2000)]), viewer, 1000);
    expect(hiddenEnemies.size).toBe(0);
  });
});
