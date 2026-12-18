import { afterEach, beforeEach, vi } from 'vitest';
import { COMBAT_TUNING, resetTuning } from '../shared/combatTuning';

// Tests run on the code defaults. Saved bench tuning (shared/combat-tuning.json) is for play only,
// so a bench save never changes test results. tests/combatTuningFile.test.ts checks the file itself.
// Rate limits are off by default so gameplay tests can act fast; rate-limit tests set the values they check.
beforeEach(() => {
  resetTuning();
  const l = COMBAT_TUNING.limits;
  for (const key of Object.keys(l) as Array<keyof typeof l>) {
    if (key.endsWith('CooldownMs') || key === 'roomsUpdateMs') l[key] = 0;
  }
  l.msgBurst = Number.POSITIVE_INFINITY;
});

// Tests that fake time must not leak it into the next test.
afterEach(() => vi.useRealTimers());
