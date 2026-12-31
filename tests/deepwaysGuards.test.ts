import { afterEach, describe, expect, it } from 'vitest';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { doorInsidePoint, findOpenDoor } from '../shared/deepwaysDoors.js';
import { generateDeepway } from '../shared/deepwaysGenerator.js';
import { DEEPWAYS_TEMPLATES, DEEPWAYS_TEMPLATE_MAPS, useDeepwaysTemplate } from '../shared/deepwaysTemplates.js';
import { resolveTraits } from '../shared/keywords.js';
import { clearDungeonArena, findPath, getArenaDefinition, setBrokenDecor, setDungeonArena, walkGridKeys } from '../shared/world.js';

// Deepways audit guards: knobs at their edges must not crash or bounce a run; door changes must reach the walk grid
const KEY = 'dungeon:sunken-crypt:guard-test';
const snapshot = { ...COMBAT_TUNING.deepways, inset: COMBAT_TUNING.dungeonRun.doorArrivalInsetPx };
afterEach(() => {
  const { inset, ...dw } = snapshot;
  Object.assign(COMBAT_TUNING.deepways, dw);
  COMBAT_TUNING.dungeonRun.doorArrivalInsetPx = inset;
  clearDungeonArena(KEY);
});

describe('Deepways knob guards', () => {
  it('a run still builds with 0 floors base and 0 grow chance', () => {
    Object.assign(COMBAT_TUNING.deepways, { floorsBase: 0, floorsPerTierC: 0, growChance: 0 });
    expect(resolveTraits(['ember', 'hollow', 'shallow'])!.floors).toBe(1);
    const dw = generateDeepway(['ember', 'hollow', 'shallow'], DEEPWAYS_TEMPLATES);
    expect(dw!.floors.length).toBe(1);
    expect(dw!.floors[0]!.rooms.length).toBeGreaterThanOrEqual(2);
  });

  it('the arrival point stays outside the door trigger whatever the inset knob says', () => {
    COMBAT_TUNING.dungeonRun.doorArrivalInsetPx = 0;
    const pad = COMBAT_TUNING.deepways.doorReachPx;
    for (const id of DEEPWAYS_TEMPLATE_MAPS.keys()) {
      useDeepwaysTemplate(id);
      const def = getArenaDefinition(id);
      const doors = def.arena?.doorSlots ?? [];
      setDungeonArena(KEY, id, false, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 0b1111);
      for (let side = 0; side < doors.length; side++) {
        const p = doorInsidePoint(def, side);
        if (p) expect(findOpenDoor(KEY, p.x, p.y, pad)).toBe(-1);
      }
    }
  });
});

describe('walk grid with broken decor', () => {
  it('a door change drops the cached grid', () => {
    const id = [...DEEPWAYS_TEMPLATE_MAPS.keys()].find((t) => (useDeepwaysTemplate(t), getArenaDefinition(t).arena?.doorSlots?.[0]))!;
    const mask = (m: number) => setDungeonArena(KEY, id, false, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, m);
    mask(0);
    setBrokenDecor(KEY, ['urn-1']);
    const def = getArenaDefinition(id);
    // A shut door blocks the straight line, so the path search builds the grid
    const door = def.arena!.doorSlots![0]!;
    findPath(KEY, def.defaultSpawn, { x: door.x + door.width / 2, y: door.y + door.height / 2 });
    expect(walkGridKeys()).toContain(KEY);
    mask(0b1111);
    expect(walkGridKeys()).not.toContain(KEY);
  });
});
