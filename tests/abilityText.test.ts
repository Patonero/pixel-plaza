import { describe, expect, it } from 'vitest';
import { WEAPON_ABILITIES } from '../shared/combat';
import { COMBAT_TUNING, describeAbility } from '../shared/combatTuning';

describe('weapon ability tooltips', () => {
  it('every ability has a short description with no unfilled tokens', () => {
    for (const ability of Object.values(WEAPON_ABILITIES)) {
      const text = describeAbility(ability);
      expect(text.trim().length, ability.id).toBeGreaterThan(10);
      expect(text.length, ability.id).toBeLessThanOrEqual(140);
      expect(text, ability.id).not.toMatch(/[{}]/);
    }
  });

  it('numbers follow the ability defs and tuning', () => {
    const mark = WEAPON_ABILITIES['hunters-mark']!;
    expect(describeAbility(mark)).toContain(`+${Math.round(mark.markBonus! * 100)}%`);
    const prevShatter = WEAPON_ABILITIES.shatter!.shatterMult;
    const prevFortune = COMBAT_TUNING.glaive.fortuneMults;
    const prevDmgMult = COMBAT_TUNING.global.playerDamageMult;
    const prevHealMult = COMBAT_TUNING.global.playerHealMult;
    WEAPON_ABILITIES.shatter!.shatterMult = 3;
    COMBAT_TUNING.glaive.fortuneMults = [0.25, 1, 4];
    COMBAT_TUNING.global.playerDamageMult = 2;
    COMBAT_TUNING.global.playerHealMult = 1.5;
    try {
      expect(describeAbility(WEAPON_ABILITIES.shatter!)).toContain('3×');
      expect(describeAbility(WEAPON_ABILITIES['fortunes-roll']!)).toContain('0.25x to 4x');
      expect(describeAbility(WEAPON_ABILITIES['sticky-bomb']!)).toContain('0.7s');
      expect(describeAbility(WEAPON_ABILITIES['sticky-bomb']!)).toContain('52 damage');
      expect(describeAbility(WEAPON_ABILITIES['crater-of-doom']!)).toContain('10 every 1s');
      expect(describeAbility(WEAPON_ABILITIES['healing-mist']!)).toContain('Heals 12 health');
      expect(describeAbility(WEAPON_ABILITIES.bloodthirst!)).toContain('25%');
    } finally {
      WEAPON_ABILITIES.shatter!.shatterMult = prevShatter;
      COMBAT_TUNING.glaive.fortuneMults = prevFortune;
      COMBAT_TUNING.global.playerDamageMult = prevDmgMult;
      COMBAT_TUNING.global.playerHealMult = prevHealMult;
    }
  });
});
