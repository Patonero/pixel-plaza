import { describe, expect, it } from 'vitest';
import { lintRoom } from '../shared/mapLint.js';
import { CLUB_LOUNGE_ROOM_DEFINITION, DUNGEON_ROOM_DEFINITIONS, ROOM_DEFINITIONS, type RoomDefinition } from '../shared/world.js';

const ALL: RoomDefinition[] = [...Object.values(ROOM_DEFINITIONS), ...Object.values(DUNGEON_ROOM_DEFINITIONS), CLUB_LOUNGE_ROOM_DEFINITION];
const byId = new Map<string, RoomDefinition>(ALL.map((d) => [d.id, d]));
const get = (id: string) => byId.get(id);

describe('map lint (#246)', () => {
  it('every room passes', () => {
    expect(ALL.flatMap((d) => lintRoom(d, get))).toEqual([]);
  });

  it('flags a spawn inside a collider', () => {
    const d = DUNGEON_ROOM_DEFINITIONS['crypt-elite'];
    const pillar = d.obstacles.find((o) => o.kind === 'circle')!;
    const bad = { ...d, defaultSpawn: { x: pillar.x, y: pillar.y } };
    expect(lintRoom(bad, get).map((i) => i.objectId)).toContain('spawn');
  });

  it('flags a walled-off exit and a missing portal target', () => {
    const d = DUNGEON_ROOM_DEFINITIONS['crypt-elite'];
    const wall = { kind: 'rect' as const, id: 'wall', x: 1000, y: 0, width: 40, height: 800 };
    expect(lintRoom({ ...d, obstacles: [...d.obstacles, wall] }, get).filter((i) => i.message.startsWith('exit unreachable'))).toHaveLength(8);

    const plaza = ROOM_DEFINITIONS['sunbeam-plaza'];
    const portals = plaza.portals.map((p, i) => (i === 0 ? { ...p, targetRoomId: 'nowhere' as typeof p.targetRoomId } : p));
    expect(lintRoom({ ...plaza, portals }, get).map((i) => i.message)).toContain('target room nowhere missing');
  });

  it('flags a cracked wall that seals the only path', () => {
    const d = DUNGEON_ROOM_DEFINITIONS['crypt-elite'];
    const sealing = { wall: { kind: 'rect' as const, id: 'seal', x: 1000, y: 0, width: 40, height: 800 }, loot: { x: 600, y: 300 } };
    const issues = lintRoom({ ...d, arena: { ...d.arena!, crackedWall: sealing } }, get);
    expect(issues.some((i) => i.objectId === 'crypt-elite-exit-0' && i.message.startsWith('exit unreachable'))).toBe(true);
  });
});
