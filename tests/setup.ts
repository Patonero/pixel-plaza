import { afterEach, beforeEach, vi } from 'vitest';
import { resetTuning } from '../shared/combatTuning';

// Tests run on the code defaults. Saved bench tuning (shared/combat-tuning.json) is for play only,
// so a bench save never changes test results. tests/combatTuningFile.test.ts checks the file itself.
beforeEach(() => resetTuning());

// Tests that fake time must not leak it into the next test.
afterEach(() => vi.useRealTimers());
