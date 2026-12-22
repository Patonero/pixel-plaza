import { describe, expect, it } from 'vitest';
import {
  COMBAT_STANCES,
  MASTERY_XP_PER_RANK,
  STANCE_IDS,
  createDefaultCombatBuild,
  getMasteryProgress,
  getMasteryRank,
} from '../shared/combat';
import {
  assignAbilityKey,
  buildsEqual,
  equipWeaponInSlot,
  swapWeaponSlots,
} from '../client/components/ArmoryModal';

describe('Armory master-detail helpers (#276)', () => {
  it('every stance has a concise 1-line tagline and getMasteryProgress matches getMasteryRank', () => {
    for (const id of STANCE_IDS) {
      expect(COMBAT_STANCES[id].tagline.trim().length).toBeGreaterThan(10);
      expect(COMBAT_STANCES[id].tagline.length).toBeLessThanOrEqual(80);
    }
    expect(getMasteryProgress(0)).toEqual({ rank: 1, currentXp: 0, nextRankXp: MASTERY_XP_PER_RANK, pct: 0 });
    expect(getMasteryProgress(45)).toEqual({ rank: 1, currentXp: 45, nextRankXp: MASTERY_XP_PER_RANK, pct: 45 });
    expect(getMasteryProgress(100)).toEqual({ rank: 2, currentXp: 0, nextRankXp: MASTERY_XP_PER_RANK, pct: 0 });
    expect(getMasteryProgress(375)).toEqual({
      rank: getMasteryRank(375),
      currentXp: 75,
      nextRankXp: MASTERY_XP_PER_RANK,
      pct: 75,
    });
  });

  it('equipWeaponInSlot swaps slots on other-slot pick and preserves per-weapon bindings', () => {
    const base = createDefaultCombatBuild();
    // Default is [lantern-blade, starbow]; customize lantern-blade abilities first
    const xp = { 'lantern-blade': 400, starbow: 400, 'raven-glaive': 400 };
    const withBladeR = assignAbilityKey(base, 'lantern-blade', 'riposte-spin', 1, xp);
    expect(withBladeR.abilities['lantern-blade']).toEqual(['lunge-strike', 'riposte-spin']);

    // Clicking other slot's weapon (starbow) into slot 0 swaps both slots cleanly
    const swapped = equipWeaponInSlot(withBladeR, 0, 'starbow');
    expect(swapped.weapons).toEqual(['starbow', 'lantern-blade']);
    expect(swapped.abilities['lantern-blade']).toEqual(['lunge-strike', 'riposte-spin']);

    // Equipping a third weapon into slot 1, then switching back, preserves lantern-blade bindings
    const withGlaive = equipWeaponInSlot(swapped, 1, 'raven-glaive');
    expect(withGlaive.weapons).toEqual(['starbow', 'raven-glaive']);
    const restored = equipWeaponInSlot(withGlaive, 1, 'lantern-blade');
    expect(restored.abilities['lantern-blade']).toEqual(['lunge-strike', 'riposte-spin']);

    // Explicit swapWeaponSlots reverses order
    expect(swapWeaponSlots(base).weapons).toEqual(['starbow', 'lantern-blade']);
  });

  it('assignAbilityKey swaps Q/R cleanly and guards Rank-1 R clicks from dirtying draft', () => {
    const base = createDefaultCombatBuild();
    // Rank 1 (0 XP): only 1 ability unlocked (lunge-strike); clicking R must be a no-op
    const rAttempt = assignAbilityKey(base, 'lantern-blade', 'lunge-strike', 1, { 'lantern-blade': 0 });
    expect(rAttempt).toBe(base);
    expect(buildsEqual(rAttempt, base)).toBe(true);

    // Locked Rank-2 ability cannot be assigned
    const lockedAttempt = assignAbilityKey(base, 'lantern-blade', 'guard-breaker', 1, { 'lantern-blade': 0 });
    expect(lockedAttempt).toBe(base);

    // Rank 4: assign guard-breaker to R, then clicking Q on guard-breaker swaps Q and R
    const xp = { 'lantern-blade': 400 };
    const bound = assignAbilityKey(base, 'lantern-blade', 'guard-breaker', 1, xp);
    expect(bound.abilities['lantern-blade']).toEqual(['lunge-strike', 'guard-breaker']);
    expect(buildsEqual(bound, base)).toBe(false);

    const swapped = assignAbilityKey(bound, 'lantern-blade', 'guard-breaker', 0, xp);
    expect(swapped.abilities['lantern-blade']).toEqual(['guard-breaker', 'lunge-strike']);
  });
});
