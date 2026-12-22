import { describe, expect, it } from 'vitest';
import { applyDiff, commit, diffFrom, emptyHistory, redo, resize, snapMove, translate, undo } from '../client/editor/mapEdit.js';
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
