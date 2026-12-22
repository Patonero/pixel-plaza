import { afterEach, describe, expect, it } from 'vitest';
import { isFogActive, isPointVisible, visionRadius } from '../client/world/drawLighting.js';
import { COMBAT_TUNING, applyTuningOverrides } from '../shared/combatTuning.js';
import { clearDungeonArena, syncDungeonArena } from '../shared/world.js';

// #315 fog of war: which rooms, and what the party sees
const KEY = 'dungeon:sunken-crypt:fog-test';
afterEach(() => clearDungeonArena(KEY));

const room = (arenaId: string, roomKind: 'combat' | 'boss' = 'combat', mutator?: 'blackout') =>
  syncDungeonArena({ instanceId: KEY, arenaId: arenaId as never, lifecycle: 'ACTIVE', roomState: 'LOCKED_COMBAT', roomKind, lightingPreset: 'act1', ...(mutator ? { mutator } : {}) });

describe('fog of war (#315)', () => {
  it('is on in dungeon rooms, off in boss rooms, outside dungeons and when the flag is 0', () => {
    room('crypt-intro');
    expect(isFogActive(KEY)).toBe(true);
    room('crypt-intro', 'boss');
    expect(isFogActive(KEY)).toBe(false);
    expect(isFogActive('lantern-grove')).toBe(false);
    room('crypt-intro');
    applyTuningOverrides({ 'tuning.dungeonRun.visibility.enabledInDungeons': 0 });
    expect(isFogActive(KEY)).toBe(false);
  });

  it('a pillar hides what is behind it; range limits vision', () => {
    room('crypt-intro'); // crypt-pillar at (420, 420)
    const r = COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx;
    const viewer = [420, 300, 0];
    expect(isPointVisible(KEY, 420, 520, viewer)).toBe(false);
    expect(isPointVisible(KEY, 520, 420, viewer)).toBe(true);
    expect(isPointVisible(KEY, 420 + r + 20, 300, viewer)).toBe(false);
  });

  it('downed viewers light only a small circle, through walls', () => {
    room('crypt-intro');
    const d = COMBAT_TUNING.dungeonRun.visibility.downedRevealRadiusPx;
    expect(isPointVisible(KEY, 420, 300 + d - 5, [420, 300, 1])).toBe(true);
    expect(isPointVisible(KEY, 420, 300 + d + 20, [420, 300, 1])).toBe(false);
  });

  it('map lights reveal along sight lines', () => {
    room('crypt-expanse'); // light at (560, 300)
    expect(isPointVisible(KEY, 600, 320, [])).toBe(true);
  });

  it('Blackout shrinks vision', () => {
    room('crypt-intro', 'combat', 'blackout');
    expect(visionRadius(KEY)).toBeCloseTo(COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx * COMBAT_TUNING.dungeonRun.mutators.blackoutVisionMult);
  });
});
