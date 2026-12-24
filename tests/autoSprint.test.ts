import { describe, expect, it } from 'vitest';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import {
  AUTO_SPRINT_DELAY_MS,
  AUTO_SPRINT_MULT,
  AUTO_SPRINT_RAMP_MS,
  computeAutoSprintMult,
} from '../shared/world.js';

describe('out-of-combat auto-sprint (#345)', () => {
  it('stays at 1x before the delay and ramps smoothly to AUTO_SPRINT_MULT', () => {
    expect(computeAutoSprintMult(0, true)).toBe(1);
    expect(computeAutoSprintMult(AUTO_SPRINT_DELAY_MS, true)).toBe(1);
    const mid = computeAutoSprintMult(AUTO_SPRINT_DELAY_MS + AUTO_SPRINT_RAMP_MS / 2, true);
    expect(mid).toBeCloseTo(1 + (AUTO_SPRINT_MULT - 1) / 2, 4);
    expect(computeAutoSprintMult(AUTO_SPRINT_DELAY_MS + AUTO_SPRINT_RAMP_MS, true)).toBeCloseTo(AUTO_SPRINT_MULT, 4);
    expect(computeAutoSprintMult(AUTO_SPRINT_DELAY_MS + 10_000, true)).toBe(AUTO_SPRINT_MULT);
  });

  it('stays at 1x when ineligible (in combat, seated, snared, etc.) and stays under server speed budget', () => {
    expect(computeAutoSprintMult(10_000, false)).toBe(1);
    expect(AUTO_SPRINT_MULT).toBeLessThan(COMBAT_TUNING.world.moveRateMult);
  });
});
