import { describe, expect, it } from 'vitest';
import { WEAPON_ABILITIES } from '../shared/combat';

describe('weapon ability tooltips', () => {
  it('every ability has a short one-line description', () => {
    for (const ability of Object.values(WEAPON_ABILITIES)) {
      expect(ability.description.trim().length, ability.id).toBeGreaterThan(10);
      expect(ability.description.length, ability.id).toBeLessThanOrEqual(90);
    }
  });
});
