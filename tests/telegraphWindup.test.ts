import { describe, expect, it } from 'vitest';
import { COMBAT_ABILITIES, ENEMY_DEFS, minWindupMs, telegraphEscapePx, type AbilityDef } from '../shared/combat.js';
import { PLAYER_SPEED } from '../shared/world.js';

const base = (over: Partial<AbilityDef>): AbilityDef => ({
  id: 't', name: 't', emoji: '', shape: 'circle', range: 0, radius: 90, telegraphMs: 0, cooldownMs: 0, effects: [], visual: '', ...over,
});

describe('telegraph wind-up floor (#216)', () => {
  it('escape distance per shape', () => {
    expect(telegraphEscapePx(base({ shape: 'circle', radius: 90 }))).toBe(90);
    expect(telegraphEscapePx(base({ shape: 'line', radius: 400, width: 30 }))).toBe(30);
    expect(telegraphEscapePx(base({ shape: 'ring', radius: 200, innerRadius: 100 }))).toBe(50);
    // 90° half-angle cone: worst point sits halfway out, escape = R / 2
    expect(telegraphEscapePx(base({ shape: 'cone', radius: 120, width: 90 }))).toBeCloseTo(60);
    // A narrow wedge is quicker to step out of than its reach
    expect(telegraphEscapePx(base({ shape: 'arc', radius: 120, width: 20 }))).toBeLessThan(120 * Math.sin(20 * Math.PI / 180));
  });

  it('floor = base + walk-out time at player speed', () => {
    expect(minWindupMs(base({ radius: 90 }), 500)).toBe(Math.round(500 + (1000 * 90) / PLAYER_SPEED));
  });

  it('every enemy ability has a finite floor above the base', () => {
    for (const def of Object.values(ENEMY_DEFS)) {
      for (const phase of def.phases) {
        for (const id of [...phase.pattern, ...(phase.hazardAbilityId ? [phase.hazardAbilityId] : [])]) {
          const ability = COMBAT_ABILITIES[id]!;
          const floor = minWindupMs(ability, 500);
          expect(Number.isFinite(floor), id).toBe(true);
          // Room-wide hits cannot be walked out of: the counter is a dodge, so the floor is the base
          if (ability.roomWide) expect(floor, id).toBe(500);
          else expect(floor, id).toBeGreaterThan(500);
        }
      }
    }
  });
});
