import { describe, expect, it } from 'vitest';
import { appendWaypoint, applyDiff, canRotate, commit, diffFrom, emptyHistory, insertWaypointAt, redo, removeWaypoint, resize, rotateObject, snapMove, translate, undo } from '../client/editor/mapEdit.js';
import { MapFile, type MapObject } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

const plaza = ROOM_MAPS.map((m) => MapFile.parse(m)).find((m) => m.id === 'sunbeam-plaza')!;
const byId = (map: MapFile, id: string) => map.objects.find((o) => o.id === id)!;

describe('map edit core (#249)', () => {
  it('a gesture squashes into one undo step; undo and redo restore exact objects', () => {
    const bench = byId(plaza, 'sakura-bench');
    const marked = new Map<string, MapObject>([[bench.id, bench]]);
    // Three live moves during one drag
    let map = plaza;
    for (let i = 1; i <= 3; i++) map = { ...map, objects: map.objects.map((o) => (o.id === bench.id ? translate(bench, 10 * i, 5 * i) : o)) };
    const diff = diffFrom(marked, map);
    expect(diff).toHaveLength(1);
    let h = commit(emptyHistory(), diff);
    expect(h.past).toHaveLength(1);

    const u = undo(h, map)!;
    expect(byId(u.map, bench.id)).toEqual(bench);
    expect(u.map.objects.map((o) => o.id)).toEqual(plaza.objects.map((o) => o.id));
    const r = redo(u.history, u.map)!;
    expect(byId(r.map, bench.id)).toMatchObject({ x: bench.x + 30, y: (bench as { y: number }).y + 15 });
    h = r.history;
    expect(undo(emptyHistory(), map)).toBeNull();
    // A new commit clears redo
    expect(commit(u.history, diff).future).toEqual([]);
    // No change, no entry
    expect(commit(h, diffFrom(marked, plaza))).toBe(h);
  });

  it('a rename keeps the object in its slot, both ways', () => {
    const i = plaza.objects.findIndex((o) => o.id === 'sakura-bench');
    const before = plaza.objects[i]!;
    const after = { ...before, id: 'bench-renamed' };
    const renamed = applyDiff(plaza, [{ id: before.id, before, after }]);
    expect(renamed.objects[i]).toEqual(after);
    expect(applyDiff(renamed, [{ id: before.id, before, after }], true).objects).toEqual(plaza.objects);
  });

  it('add and delete diffs round trip', () => {
    const light: MapObject = { id: 'l-new', kind: 'light', x: 5, y: 5 };
    const added = applyDiff(plaza, [{ id: light.id, before: null, after: light }]);
    expect(byId(added, 'l-new')).toEqual(light);
    expect(applyDiff(added, [{ id: light.id, before: null, after: light }], true).objects).toEqual(plaza.objects);
  });

  it('translate carries seats, loot and pack trigger; resize keeps a minimum size', () => {
    const prop = translate({ id: 'p', kind: 'prop', propKind: 'seat', label: '', x: 10, y: 10, radius: 5, seatX: 12, seatY: 20 }, 3, 4);
    expect(prop).toMatchObject({ x: 13, y: 14, seatX: 15, seatY: 24 });
    const pack = translate({ id: 'k', kind: 'pack', zone: { x: 0, y: 0, width: 5, height: 5 }, trigger: { x: 10, y: 10, width: 5, height: 5 } }, 2, 2);
    expect(pack).toMatchObject({ zone: { x: 2, y: 2 }, trigger: { x: 12, y: 12 } });
    const wall = translate({ id: 'w', kind: 'cracked-wall', x: 0, y: 0, width: 10, height: 10, lootX: 50, lootY: 50 }, 1, 1);
    expect(wall).toMatchObject({ x: 1, lootX: 51 });

    const rect: MapObject = { id: 'r', kind: 'obstacle-rect', x: 100, y: 100, width: 50, height: 40 };
    expect(resize(rect, 'se', 180, 160)).toMatchObject({ x: 100, y: 100, width: 80, height: 60 });
    expect(resize(rect, 'nw', 90, 95)).toMatchObject({ x: 90, y: 95, width: 60, height: 45 });
    expect(resize(rect, 'w', 400, 0)).toMatchObject({ x: 146, width: 4 });
    expect(resize({ id: 'c', kind: 'obstacle-circle', x: 0, y: 0, radius: 10 }, 'r', 30, 40)).toMatchObject({ radius: 50 });
    // NPC: moving the post carries its route; a waypoint handle moves one node
    const npc: MapObject = { id: 'npc-x', kind: 'npc', x: 10, y: 10, facing: 'down', waypoints: [{ x: 10, y: 10 }, { x: 50, y: 10 }] };
    expect(translate(npc, 5, 5)).toMatchObject({ x: 15, waypoints: [{ x: 15, y: 15 }, { x: 55, y: 15 }] });
    expect(resize(npc, 'wp1', 80, 30)).toMatchObject({ x: 10, waypoints: [{ x: 10, y: 10 }, { x: 80, y: 30 }] });
  });

  it('smart guides beat the grid; free placement keeps the position', () => {
    const moving = { x: 103, y: 47, width: 20, height: 20 };
    const other = { x: 200, y: 50, width: 40, height: 40 };
    // y edge 47 is 3 from 50; x has no guide within 4, so the grid wins
    const s = snapMove(moving, [other], { step: 20, offset: 0 }, 4);
    expect(s).toEqual({ dx: -3, dy: 3, guides: [{ axis: 'y', at: 50 }] });
    expect(snapMove(moving, [], null, 4)).toEqual({ dx: 0, dy: 0, guides: [] });
    // Centre-to-centre on x
    expect(snapMove({ x: 208, y: 0, width: 20, height: 20 }, [other], null, 4).dx).toBe(2);
  });
});

describe('object palette (#250)', async () => {
  const { ADDABLE_KINDS, cloneObjects, freeId, newObject } = await import('../client/editor/objectPalette.js');
  it('every addable kind parses and lands where asked; ids stay unique', () => {
    for (const kind of ADDABLE_KINDS) {
      const o = newObject(plaza, kind, 300, 200);
      expect(o.kind).toBe(kind);
      expect(plaza.objects.some((p) => p.id === o.id)).toBe(false);
    }
    expect(newObject(plaza, 'light', 300, 200)).toMatchObject({ x: 300, y: 200 });
    expect(freeId(plaza, 'sakura-bench')).toBe('sakura-bench-2');
    const copies = cloneObjects(plaza, [byId(plaza, 'sakura-bench'), byId(plaza, 'sakura-bench')], 20, 20);
    expect(copies.map((c) => c.id)).toEqual(['sakura-bench-2', 'sakura-bench-3']);
    expect(MapFile.safeParse({ ...plaza, objects: [...plaza.objects, ...copies] }).success).toBe(true);
  });
});

describe('local map check (#250)', async () => {
  const { checkMapLocally } = await import('../client/editor/mapCheck.js');
  it('passes a clean map and reports schema and lint problems by object id', () => {
    expect(checkMapLocally(plaza)).toEqual([]);
    const fountain = byId(plaza, 'fountain-basin') as { x: number; y: number };
    const blocked = { ...plaza, objects: plaza.objects.map((o) => (o.kind === 'spawn' ? { ...o, x: fountain.x, y: fountain.y } : o)) };
    // One root cause, not a cascade of unreachable objects
    expect(checkMapLocally(blocked).filter((i) => i.roomId === 'sunbeam-plaza').map((i) => i.objectId)).toEqual(['spawn']);
    const dup = { ...plaza, objects: [...plaza.objects, byId(plaza, 'sakura-bench')] };
    expect(checkMapLocally(dup)[0]!.message).toMatch(/duplicate object id sakura-bench/);
  });

  it('names arena markers by object id, also after a rename (#252)', () => {
    const rest = ROOM_MAPS.map((m) => MapFile.parse(m)).find((m) => m.id === 'crypt-rest')!;
    expect(checkMapLocally(rest)).toEqual([]);
    // Renamed and moved onto a pillar: lint says player-spawn-0, the editor shows entry-a
    const moved = { ...rest, objects: rest.objects.map((o) => (o.id === 'player-spawn-0' ? { ...o, id: 'entry-a', x: 380, y: 470 } : o)) };
    const issues = checkMapLocally(moved).filter((i) => i.roomId === 'crypt-rest');
    expect(issues.map((i) => i.objectId)).toContain('entry-a');
    expect(issues.every((i) => !/player-spawn-0/.test(i.objectId + i.message))).toBe(true);
  });
});

describe('object rotation', () => {
  it('swaps width and height around center for crypt-ruined-wall', () => {
    const wall: MapObject = { id: 'w1', kind: 'decor', decorKind: 'crypt-ruined-wall', x: 100, y: 100, params: {} };
    expect(canRotate(wall)).toBe(true);
    const r1 = rotateObject(wall, 20);
    expect(r1).toMatchObject({ x: 140, y: 60, params: { width: 40, height: 120 } });
    // Rotating back restores defaults (empty overrides) and original position
    const r2 = rotateObject(r1, 20);
    expect(r2).toMatchObject({ x: 100, y: 100, params: {} });
  });

  it('cycles 4 orientations for crypt-gatepost-arch', () => {
    const arch: MapObject = { id: 'a1', kind: 'decor', decorKind: 'crypt-gatepost-arch', x: 100, y: 100, params: {} };
    expect(canRotate(arch)).toBe(true);
    const s1 = rotateObject(arch);
    expect(s1).toMatchObject({ x: 70, y: 130, params: { vertical: false } });
    const s2 = rotateObject(s1);
    expect(s2).toMatchObject({ x: 100, y: 100, params: { flip: true } });
    const s3 = rotateObject(s2);
    expect(s3).toMatchObject({ x: 70, y: 130, params: { vertical: false, flip: true } });
    const s4 = rotateObject(s3);
    expect(s4).toMatchObject({ x: 100, y: 100, params: {} });
  });

  it('flips vertical and keeps center stable for crypt-sarcophagus', () => {
    const sarc: MapObject = { id: 's1', kind: 'decor', decorKind: 'crypt-sarcophagus', x: 100, y: 100, params: {} };
    expect(canRotate(sarc)).toBe(true);
    const r1 = rotateObject(sarc, 20);
    expect(r1).toMatchObject({ x: 80, y: 120, params: { vertical: false } });
    const r2 = rotateObject(r1, 20);
    expect(r2).toMatchObject({ x: 100, y: 100, params: {} });
  });

  it('rotates obstacle-rect and cycles npc facing', () => {
    const rect: MapObject = { id: 'r1', kind: 'obstacle-rect', x: 100, y: 100, width: 120, height: 40 };
    expect(canRotate(rect)).toBe(true);
    expect(rotateObject(rect, 20)).toMatchObject({ x: 140, y: 60, width: 40, height: 120 });

    let npc: MapObject = { id: 'n1', kind: 'npc', x: 10, y: 20, facing: 'up', waypoints: [] };
    expect(canRotate(npc)).toBe(true);
    npc = rotateObject(npc);
    expect(npc).toMatchObject({ facing: 'right' });
    npc = rotateObject(npc);
    expect(npc).toMatchObject({ facing: 'down' });
    npc = rotateObject(npc);
    expect(npc).toMatchObject({ facing: 'left' });
    npc = rotateObject(npc);
    expect(npc).toMatchObject({ facing: 'up' });
  });

  it('reports non-rotatable objects cleanly', () => {
    const spawn: MapObject = { id: 'spawn', kind: 'spawn', x: 50, y: 50 };
    const post: MapObject = { id: 'p1', kind: 'decor', decorKind: 'crypt-wall-post', x: 100, y: 100, params: {} };
    expect(canRotate(spawn)).toBe(false);
    expect(canRotate(post)).toBe(false);
    expect(rotateObject(spawn)).toEqual(spawn);
    expect(rotateObject(post)).toEqual(post);
  });
});

describe('NPC route tools (#363)', () => {
  type Npc = Extract<MapObject, { kind: 'npc' }>;
  const npc = (waypoints: Npc['waypoints'], patrol?: Npc['patrol']): Npc => ({ id: 'n', kind: 'npc', x: 0, y: 0, facing: 'down', waypoints, ...(patrol ? { patrol } : {}) });
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];

  it('starts an empty route at the post, then appends', () => {
    const first = appendWaypoint(npc([]), 50, 50);
    expect(first.npc.waypoints).toEqual([{ x: 0, y: 0 }, { x: 50, y: 50 }]);
    expect(first.index).toBe(1);
    expect(appendWaypoint(first.npc, 200, 200).npc.waypoints.at(-1)).toEqual({ x: 200, y: 200 });
  });

  it('inserts on the nearest segment, or nothing when none is within tolerance', () => {
    const mid = insertWaypointAt(npc(square), 50, 3, 8)!;
    expect(mid.index).toBe(1);
    expect(mid.npc.waypoints[1]).toEqual({ x: 50, y: 3 });
    expect(insertWaypointAt(npc(square), 50, 50, 8)).toBeNull();
    expect(insertWaypointAt(npc([]), 0, 0, 8)).toBeNull();
  });

  it('only a loop route has a closing segment to insert on', () => {
    // (15, 40): 15 px from the loop's closing segment (0,100)-(0,0), 40 px from segment 0-1
    expect(insertWaypointAt(npc(square), 15, 40, 45)!.index).toBe(4);
    expect(insertWaypointAt(npc(square, 'pingpong'), 15, 40, 45)!.index).toBe(1);
    expect(insertWaypointAt(npc(square, 'once'), 15, 40, 20)).toBeNull();
  });

  it('removes a node and keeps per-node waits on the others', () => {
    const withWait = npc([{ x: 0, y: 0 }, { x: 10, y: 0, waitMs: 5000 }, { x: 20, y: 0 }]);
    expect(removeWaypoint(withWait, 0).waypoints).toEqual([{ x: 10, y: 0, waitMs: 5000 }, { x: 20, y: 0 }]);
    expect(translate(withWait, 5, 5).kind === 'npc' && (translate(withWait, 5, 5) as Npc).waypoints[1]).toEqual({ x: 15, y: 5, waitMs: 5000 });
  });
});
