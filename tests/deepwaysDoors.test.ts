import { afterEach, describe, expect, it } from 'vitest';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { doorArrivalPoint, findOpenDoor, oppositeDoor } from '../shared/deepwaysDoors.js';
import { canSee } from '../shared/los.js';
import { lintRoom } from '../shared/mapLint.js';
import { DOOR_SIDES, MapFile, loadMap } from '../shared/mapSchema.js';
import {
  DOOR_SLOT_BASE,
  DUNGEON_ARENA_IDS,
  DYNAMIC_SLOTS,
  clearDungeonArena,
  dynamicObstacle,
  getArenaDefinition,
  registerRoomTemplate,
  resolveCollisions,
  syncDungeonArena,
  type ArenaTemplateId,
} from '../shared/world.js';

// #379: Deepways door slots N/E/S/W with a door mask
const ID = 'dw-door-test';
const KEY = 'dungeon:deepways:door-test';
const SIZE = 600;
const DOORS = {
  n: { x: 270, y: 20, width: 60, height: 40 },
  e: { x: 540, y: 270, width: 40, height: 60 },
  s: { x: 270, y: 540, width: 60, height: 40 },
  w: { x: 20, y: 270, width: 40, height: 60 },
};
const raw = (id: string, extra: object[] = []) => ({
  formatVersion: 1, id, name: 'Doors', tagline: 'Doors', backdropColor: '#000000', accentColor: '#ffffff',
  mapPos: { col: 0, row: 0 }, combatEnabled: true, instancedOnly: true, width: SIZE, height: SIZE,
  objects: [
    { id: 'spawn', kind: 'spawn', x: 300, y: 300 },
    ...DOOR_SIDES.map((side) => ({ id: `door-${side}`, kind: 'exit-gate', side, ...DOORS[side] })),
    ...extra,
  ],
});
const centre = (side: (typeof DOOR_SIDES)[number]) => ({ x: DOORS[side].x + DOORS[side].width / 2, y: DOORS[side].y + DOORS[side].height / 2 });
const play = (doorMask: number, cleared: boolean, arenaId: ArenaTemplateId = ID) =>
  syncDungeonArena({ instanceId: KEY, arenaId, lifecycle: 'ACTIVE', roomState: cleared ? 'CLEARED' : 'LOCKED_COMBAT', roomKind: 'combat', lightingPreset: 'act1', doorMask });

afterEach(() => clearDungeonArena(KEY));

describe('Deepways doors (#379)', () => {
  it('builds door slots by side, apart from exit gates', () => {
    const def = loadMap(raw(ID));
    expect(def.arena?.exitGates).toHaveLength(0);
    expect(def.arena?.doorSlots?.map((d) => d?.id)).toEqual(DOOR_SIDES.map((s) => `door-${s}`));
    expect(MapFile.safeParse(raw(ID, [{ id: 'door-n2', kind: 'exit-gate', side: 'n', ...DOORS.n }])).success).toBe(false);
  });

  it('every mask with 1 to 4 doors: open doors pass, the rest collide as wall', () => {
    for (let mask = 1; mask < 1 << DOOR_SIDES.length; mask++) {
      registerRoomTemplate(loadMap(raw(ID)));
      play(mask, true);
      DOOR_SIDES.forEach((side, i) => {
        const open = (mask & (1 << i)) !== 0;
        expect(dynamicObstacle(KEY, DOOR_SLOT_BASE + i) === null).toBe(open);
        const c = centre(side);
        const p = resolveCollisions(c.x, c.y, undefined, KEY);
        expect(p.x === c.x && p.y === c.y).toBe(open);
        expect(findOpenDoor(KEY, c.x, c.y, 0)).toBe(open ? i : -1);
      });
    }
  });

  it('locked doors block movement, sight and the door check', () => {
    registerRoomTemplate(loadMap(raw(ID)));
    play(0b1111, false);
    for (const side of DOOR_SIDES) {
      const c = centre(side);
      const p = resolveCollisions(c.x, c.y, undefined, KEY);
      expect(p.x !== c.x || p.y !== c.y).toBe(true);
      expect(findOpenDoor(KEY, c.x, c.y, 0)).toBe(-1);
    }
    // The north door shuts a sight line out through it
    expect(canSee(KEY, 300, 300, 300, DOORS.n.y + 1)).toBe(false);
    play(0b1111, true);
    expect(canSee(KEY, 300, 300, 300, DOORS.n.y + 1)).toBe(true);
  });

  it('arrival is inside the opposite door', () => {
    const def = loadMap(raw(ID));
    const inset = COMBAT_TUNING.dungeonRun.doorArrivalInsetPx;
    // Leave north: arrive at the south door of the next room
    expect(oppositeDoor(0)).toBe(2);
    expect(doorArrivalPoint(def, 0)).toEqual({ x: centre('s').x, y: DOORS.s.y - inset });
    expect(doorArrivalPoint(def, 1)).toEqual({ x: DOORS.w.x + DOORS.w.width + inset, y: centre('w').y });
    const noNorth = loadMap({ ...raw(ID), objects: raw(ID).objects.filter((o) => o.id !== 'door-n') });
    expect(doorArrivalPoint(noNorth, 2)).toBeNull();
  });

  it('lint flags a door cut off from the others', () => {
    expect(lintRoom(loadMap(raw(ID)), () => undefined)).toEqual([]);
    // A wall from top to bottom shuts the east door away
    const cut = loadMap(raw(ID, [{ id: 'split', kind: 'obstacle-rect', x: 420, y: 0, width: 40, height: SIZE }]));
    const issues = lintRoom(cut, () => undefined);
    expect(issues.some((i) => i.objectId === 'door-e' && i.message.startsWith('door unreachable'))).toBe(true);
  });

  it('current-mode arenas have no door slots and no door colliders', () => {
    for (const id of DUNGEON_ARENA_IDS) {
      expect(getArenaDefinition(id).arena?.doorSlots).toBeUndefined();
      play(0b1111, false, id);
      for (let i = DOOR_SLOT_BASE; i < DYNAMIC_SLOTS; i++) expect(dynamicObstacle(KEY, i)).toBeNull();
    }
  });
});
