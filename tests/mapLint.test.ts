import { describe, expect, it } from 'vitest';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { lintRoom } from '../shared/mapLint.js';
import { BLOCKED_TERMS } from '../shared/names.js';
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

  it('checks NPC errands: reward item, reward cap, target room, unique id (#365)', () => {
    const plaza = ROOM_DEFINITIONS['sunbeam-plaza'];
    const milo = plaza.npcs!.find((n) => n.id === 'npc-milo')!;
    const withMilo = (errand: object) => lintRoom({ ...plaza, npcs: plaza.npcs!.map((n) => (n.id === milo.id ? { ...n, errand: { ...milo.errand!, ...errand } } : n)) }, get).map((i) => i.message);
    expect(lintRoom(plaza, get)).toEqual([]);
    expect(withMilo({ rewardItemId: 'not-an-item' })).toContain('errand reward item not-an-item is unknown');
    expect(withMilo({ rewardSunbeams: COMBAT_TUNING.world.errandRewardMaxSunbeams + 1 }).some((m) => m.startsWith('errand reward is over'))).toBe(true);
    expect(withMilo({ rewardSunbeams: COMBAT_TUNING.world.errandRewardMaxSunbeams }).some((m) => m.startsWith('errand reward is over'))).toBe(false);
    expect(withMilo({ objective: { kind: 'visit_room', targetRoomId: 'sunbeam-plaza', targetCount: 1 } })).toContain('errand target room must be another plaza room');
    // Bram's errand id lives in the library: reusing it here clashes; renaming Milo's drops a repo id
    const bram = ROOM_DEFINITIONS['cozy-library'].npcs!.find((n) => n.errand)!.errand!;
    expect(withMilo({ id: bram.id })).toContain(`errand id ${bram.id} is already used`);
    expect(withMilo({ id: 'errand-milo-new' })).toContain(`errand ${milo.errand!.id} is used by the game and cannot be removed or renamed`);
  });

  it('flags NPC text with a blocked term (#364)', () => {
    const grove = ROOM_DEFINITIONS['lantern-grove'];
    const npcs = grove.npcs!.map((n, i) => (i === 0 ? { ...n, lines: [...n.lines, `hello ${BLOCKED_TERMS[0]}`] } : n));
    expect(lintRoom({ ...grove, npcs }, get).map((i) => i.message)).toContain('npc text has a blocked term');
    expect(lintRoom(grove, get).map((i) => i.message)).not.toContain('npc text has a blocked term');
  });

  it('flags a walled-off NPC waypoint (#362)', () => {
    const grove = ROOM_DEFINITIONS['lantern-grove'];
    const n0 = grove.npcs![0]!;
    const c = { x: n0.x + 200, y: n0.y + 200 };
    const box = (id: string, x: number, y: number, width: number, height: number) => ({ kind: 'rect' as const, id, x, y, width, height });
    const walls = [box('bw-n', c.x - 60, c.y - 60, 120, 10), box('bw-s', c.x - 60, c.y + 50, 120, 10), box('bw-w', c.x - 60, c.y - 60, 10, 120), box('bw-e', c.x + 50, c.y - 60, 10, 120)];
    const npcs = grove.npcs!.map((n, i) => (i === 0 ? { ...n, waypoints: [{ x: n.x, y: n.y }, c] } : n));
    expect(lintRoom({ ...grove, obstacles: [...grove.obstacles, ...walls], npcs }, get).map((i) => i.message)).toContain('waypoint 1 unreachable from spawn');
  });

  it('flags a one-node NPC route (#361)', () => {
    const grove = ROOM_DEFINITIONS['lantern-grove'];
    const npcs = grove.npcs!.map((n, i) => (i === 0 ? { ...n, waypoints: [{ x: n.x, y: n.y }] } : n));
    expect(lintRoom({ ...grove, npcs }, get).map((i) => i.message)).toContain('route needs at least 2 nodes');
  });

  it('refuses renaming a repo NPC: the game keys off its id (#366)', () => {
    const library = ROOM_DEFINITIONS['cozy-library'];
    const npcs = library.npcs!.map((n, i) => (i === 0 ? { ...n, id: 'npc-renamed' } : n));
    const msgs = lintRoom({ ...library, npcs }, get).map((i) => `${i.objectId}: ${i.message}`);
    expect(msgs).toContain(`${library.npcs![0]!.id}: npc is used by the game and cannot be removed`);
  });

  it('flags NPC and mob posts in colliders and unknown enemies (#267)', () => {
    const grove = ROOM_DEFINITIONS['lantern-grove'];
    const pillar = grove.obstacles.find((o) => o.kind === 'circle')!;
    const npcs = grove.npcs!.map((n, i) => (i === 0 ? { ...n, x: pillar.x, y: pillar.y, waypoints: [{ x: pillar.x, y: pillar.y }] } : n));
    const mobSpawns = grove.mobSpawns!.map((m, i) => (i === 0 ? { ...m, enemyId: 'nobody', x: pillar.x, y: pillar.y } : m));
    const msgs = lintRoom({ ...grove, npcs, mobSpawns }, get).map((i) => `${i.objectId}: ${i.message}`);
    expect(msgs).toContain(`${npcs[0]!.id}: npc post is inside a collider or the edge`);
    expect(msgs).toContain(`${npcs[0]!.id}: waypoint 0 is inside a collider or the edge`);
    expect(msgs).toContain(`${mobSpawns[0]!.id}: unknown enemy nobody`);
    expect(msgs).toContain(`${mobSpawns[0]!.id}: mob post is inside a collider or the edge`);
  });
});
