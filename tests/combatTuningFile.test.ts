import { describe, expect, it } from 'vitest';
import tuningFile from '../shared/combat-tuning.json' with { type: 'json' };
import { getTuningKnob } from '../shared/combatTuning';

// The saved bench file must only hold live knobs inside their ranges; otherwise the server
// would silently drop or clamp a value the designer meant to ship.
describe('shared/combat-tuning.json', () => {
  it('every saved value is a known knob inside its range', () => {
    for (const [path, value] of Object.entries(tuningFile as Record<string, unknown>)) {
      const knob = getTuningKnob(path);
      expect(knob, `${path} is not a tuning knob (renamed or removed?)`).toBeDefined();
      expect(typeof value, path).toBe('number');
      expect(value as number, path).toBeGreaterThanOrEqual(knob!.min);
      expect(value as number, path).toBeLessThanOrEqual(knob!.max);
    }
  });
});
