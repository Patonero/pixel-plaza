import { describe, expect, it } from 'vitest';
import { WEAPON_ABILITIES } from '../shared/combat';
import { COMBAT_TUNING, describeAbility } from '../shared/combatTuning';

describe('weapon ability tooltips', () => {
  it('every ability has a short one-line description with no unfilled tokens', () => {
    for (const ability of Object.values(WEAPON_ABILITIES)) {
      const text = describeAbility(ability);
      expect(text.trim().length, ability.id).toBeGreaterThan(10);
      expect(text.length, ability.id).toBeLessThanOrEqual(90);
      expect(text, ability.id).not.toMatch(/[{}]/);
    }
  });

  it('numbers follow the ability defs and tuning', () => {
    const mark = WEAPON_ABILITIES['hunters-mark']!;
    expect(describeAbility(mark)).toContain(`+${Math.round(mark.markBonus! * 100)}%`);
    WEAPON_ABILITIES.shatter!.shatterMult = 3;
    COMBAT_TUNING.glaive.fortuneMults = [0.25, 1, 4];
    try {
      expect(describeAbility(WEAPON_ABILITIES.shatter!)).toContain('3×');
      expect(describeAbility(WEAPON_ABILITIES['fortunes-roll']!)).toContain('×0.25 to ×4');
    } finally {
      WEAPON_ABILITIES.shatter!.shatterMult = 2.5;
    }
  });
});
