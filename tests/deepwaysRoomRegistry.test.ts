import { afterEach, describe, expect, it } from 'vitest';
import { canSee, getSightSegments } from '../shared/los.js';
import { loadMap } from '../shared/mapSchema.js';
import {
  clearDungeonArena,
  findPath,
  getArenaDefinition,
  getRoomDefinition,
  isArenaTemplateId,
  registerRoomTemplate,
  resolveCollisions,
  resolveRoomTemplateId,
  setDungeonArena,
  walkGridKeys,
  type RuntimeRoomId,
} from '../shared/world.js';

// #378: a run-time template plays in an arena slot and leaves no cache behind
const ID: RuntimeRoomId = 'dw-test-room';
const KEY = 'dungeon:deepways:registry-test';
const KEY2 = 'dungeon:deepways:registry-test-2';
// 600x400 room with a wall across the middle and a gap at the bottom
const WALL = { x: 280, y: 0, width: 40, height: 300 };
const raw = (id: string) => ({
  formatVersion: 1, id, name: 'Test', tagline: 'Test', backdropColor: '#000000', accentColor: '#ffffff',
  mapPos: { col: 0, row: 0 }, combatEnabled: true, instancedOnly: true, width: 600, height: 400,
  objects: [
    { id: 'spawn', kind: 'spawn', x: 80, y: 200 },
    { id: 'ps-0', kind: 'player-spawn', x: 80, y: 200 },
    { id: 'wall', kind: 'obstacle-rect', ...WALL },
  ],
});

afterEach(() => {
  clearDungeonArena(KEY);
  clearDungeonArena(KEY2);
});

describe('run-time room registry (#378)', () => {
  it('refuses ids without the run-time prefix', () => {
    expect(() => registerRoomTemplate(loadMap(raw('test-room')))).toThrow();
  });

  it('plays a registered template in a slot: collision, sight, path', () => {
    registerRoomTemplate(loadMap(raw(ID)));
    setDungeonArena(KEY, ID, true);
    expect(resolveRoomTemplateId(KEY)).toBe(ID);
    expect(getRoomDefinition(KEY)).toBe(getArenaDefinition(ID));
    // Pushed out of the wall
    const p = resolveCollisions(WALL.x + 5, 100, undefined, KEY);
    expect(p.x < WALL.x || p.x > WALL.x + WALL.width).toBe(true);
    expect(canSee(KEY, 100, 100, 500, 100)).toBe(false);
    expect(canSee(KEY, 100, 350, 500, 350)).toBe(true);
    // The path goes round the wall through the gap
    const path = findPath(KEY, { x: 100, y: 100 }, { x: 500, y: 100 });
    expect(path.some((pt) => pt.y > WALL.height)).toBe(true);
    expect(walkGridKeys().some((k) => k.startsWith(`${ID}|`))).toBe(true);
  });

  it('keeps the template while another slot plays it, then frees it', () => {
    registerRoomTemplate(loadMap(raw(ID)));
    setDungeonArena(KEY, ID, true);
    setDungeonArena(KEY2, ID, true);
    findPath(KEY, { x: 100, y: 100 }, { x: 500, y: 100 });
    clearDungeonArena(KEY);
    expect(isArenaTemplateId(ID)).toBe(true);
    // Room drop: the slot moves to another template
    setDungeonArena(KEY2, 'crypt-intro', true);
    expect(isArenaTemplateId(ID)).toBe(false);
    expect(() => getArenaDefinition(ID)).toThrow();
    expect(walkGridKeys().some((k) => k.startsWith(`${ID}|`))).toBe(false);
  });

  it('sight segments follow a replaced definition', () => {
    registerRoomTemplate(loadMap(raw(ID)));
    setDungeonArena(KEY, ID, true);
    const first = getSightSegments(KEY);
    clearDungeonArena(KEY);
    const open = { ...raw(ID), objects: raw(ID).objects.filter((o) => o.id !== 'wall') };
    registerRoomTemplate(loadMap(open));
    setDungeonArena(KEY, ID, true);
    expect(getSightSegments(KEY)).not.toBe(first);
    expect(canSee(KEY, 100, 100, 500, 100)).toBe(true);
  });
});
