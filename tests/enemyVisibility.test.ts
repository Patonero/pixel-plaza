import { afterEach, describe, expect, it } from 'vitest';
import { hiddenEnemies, hiddenPickups, updateHiddenEntities } from '../client/world/enemyVisibility.js';
import type { CombatSnapshotState } from '../shared/combat.js';
import { applyTuningOverrides } from '../shared/combatTuning.js';
import { clearDungeonArena, syncDungeonArena } from '../shared/world.js';
import { mapPoint } from './mapPoint.js';

// #316 hide what the party cannot see
const KEY = 'dungeon:sunken-crypt:hide-test';
afterEach(() => clearDungeonArena(KEY));
const room = () => syncDungeonArena({ instanceId: KEY, arenaId: 'crypt-hall-b' as never, lifecycle: 'ACTIVE', roomState: 'LOCKED_COMBAT', roomKind: 'combat', lightingPreset: 'act1' });

const enemy = (id: string, x: number, y: number, extra: object = {}) => ({ id, x, y, alive: true, radius: 16, ...extra });
const snap = (enemies: object[], pickups: object[] = []) => ({ enemies, pickups }) as unknown as CombatSnapshotState;
// Viewer just above the crypt-hall-b pillar; behind it is hidden, beside it is in sight
const P = mapPoint('crypt-hall-b', 'gallery-pillar');
const viewer = [P.x, P.y - 120, 0];
const BEHIND = { x: P.x, y: P.y + 100 };

describe('hidden entities (#316)', () => {
  it('hides an enemy behind a pillar, shows one in sight', () => {
    room();
    updateHiddenEntities(KEY, snap([enemy('behind', BEHIND.x, BEHIND.y), enemy('open', P.x + 100, P.y)]), viewer, 1000);
    expect([...hiddenEnemies]).toEqual(['behind']);
  });

  it('a wind-up reveal shows a hidden enemy until revealUntil', () => {
    room();
    updateHiddenEntities(KEY, snap([enemy('behind', BEHIND.x, BEHIND.y, { revealUntil: 1500 })]), viewer, 1000);
    expect(hiddenEnemies.size).toBe(0);
    updateHiddenEntities(KEY, snap([enemy('behind', BEHIND.x, BEHIND.y, { revealUntil: 1500 })]), viewer, 1600);
    expect(hiddenEnemies.has('behind')).toBe(true);
  });

  it('pickups show through fog unless the knob hides them', () => {
    room();
    const pk = [{ id: 'p1', x: BEHIND.x, y: BEHIND.y }];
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
