import { beforeEach } from 'vitest';
import { resetTuning } from '../shared/combatTuning';

// Tests run on the code defaults. Saved bench tuning (shared/combat-tuning.json) is for play only,
// so a bench save never changes test results. tests/combatTuningFile.test.ts checks the file itself.
beforeEach(() => resetTuning());
