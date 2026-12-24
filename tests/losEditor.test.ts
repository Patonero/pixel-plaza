import { describe, expect, it } from 'vitest';
import { WALL_THICKNESS, computeHiddenCells, editorSightSegments, wallSegment } from '../client/editor/losTools.js';
import { hasSightLine } from '../shared/los.js';
import { MAX_FOG_LIGHTS, lintMap, lintRoom } from '../shared/mapLint.js';
import { MapFile, toRoomDefinition } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

// #314 map editor line-of-sight tools and lints
const crypt = MapFile.parse(ROOM_MAPS.find((m) => m.id === 'crypt-intro'));
const withObjects = (objects: unknown[]) => MapFile.parse({ ...crypt, objects: [...crypt.objects, ...objects] });
const lint = (m: MapFile) => lintRoom(toRoomDefinition(m), () => undefined).filter((i) => !i.message.includes('target room'));

describe('wall chain (#314)', () => {
  it('locks each step to its dominant axis and overlaps corners by half the thickness', () => {
    const h = wallSegment(100, 100, 300, 120)!;
    expect(h.end).toEqual({ x: 300, y: 100 });
    expect(h.rect).toEqual({ x: 100 - WALL_THICKNESS / 2, y: 100 - WALL_THICKNESS / 2, width: 200 + WALL_THICKNESS, height: WALL_THICKNESS });
    const v = wallSegment(300, 100, 310, 400)!;
    expect(v.end).toEqual({ x: 300, y: 400 });
    expect(v.rect.width).toBe(WALL_THICKNESS);
    expect(wallSegment(0, 0, 3, 2)).toBeNull();
  });
});

describe('editor sight segments (#314)', () => {
  it('a drawn wall blocks sight; exit gates block as in a locked room', () => {
    const seg = wallSegment(500, 200, 500, 400)!;
    const m = withObjects([{ id: 'wall', kind: 'obstacle-rect', ...seg.rect }]);
    const segs = editorSightSegments(m, toRoomDefinition(m));
    expect(hasSightLine(segs, 450, 300, 550, 300)).toBe(false);
    const gate = toRoomDefinition(m).arena!.exitGates[0]!;
    expect(hasSightLine(segs, gate.x - 30, gate.y + gate.height / 2, gate.x + gate.width / 2, gate.y + gate.height / 2)).toBe(false);
  });

  it('excludes exit gates when doorsOcclude is false (#318)', () => {
    const def = toRoomDefinition(crypt);
    const gate = def.arena!.exitGates[0]!;
    const segsClosed = editorSightSegments(crypt, def, true);
    const segsOpen = editorSightSegments(crypt, def, false);
    const ax = gate.x - 30;
    const ay = gate.y + gate.height / 2;
    const bx = gate.x + gate.width / 2;
    const by = gate.y + gate.height / 2;
    expect(hasSightLine(segsClosed, ax, ay, bx, by)).toBe(false);
    expect(hasSightLine(segsOpen, ax, ay, bx, by)).toBe(true);
  });
});

describe('hidden-area heatmap (#318)', () => {
  it('marks cells behind a sight-blocking wall as hidden and clear cells near spawn as visible', () => {
    const def0 = toRoomDefinition(crypt);
    const spawn = def0.arena!.playerSpawns[0]!;
    // Vertical wall 120px east of spawn spanning the room height
    const wallX = spawn.x + 120;
    const m = withObjects([{ id: 'blind-wall', kind: 'obstacle-rect', x: wallX, y: 0, width: 16, height: 1200 }]);
    const def = toRoomDefinition(m);
    const segs = editorSightSegments(m, def, true);
    const cellSize = 40;
    const { cols, hidden } = computeHiddenCells(m, def, segs, cellSize);

    // Cell right next to spawn (clear LoS, well inside vision radius)
    const visC = Math.floor((spawn.x + 40) / cellSize);
    const visR = Math.floor(spawn.y / cellSize);
    expect(hidden[visR * cols + visC]).toBe(0);

    // Cell far behind the wall (blocked from all spawns and lights)
    const hidC = Math.floor((wallX + 200) / cellSize);
    const hidR = Math.floor(spawn.y / cellSize);
    expect(hidden[hidR * cols + hidC]).toBe(1);
  });
});

describe('pack trigger visibility lint (#318)', () => {
  it('warns when a pack trigger is sealed behind walls or outside vision, and passes when visible', () => {
    const spawn = toRoomDefinition(crypt).arena!.playerSpawns[0]!;
    // Visible pack trigger right in front of spawn
    const visibleMap = withObjects([
      {
        id: 'pack-visible',
        kind: 'pack',
        zone: { x: spawn.x + 80, y: spawn.y - 40, width: 80, height: 80 },
        trigger: { x: spawn.x + 40, y: spawn.y - 60, width: 140, height: 140 },
      },
    ]);
    expect(lintMap(visibleMap).some((i) => i.objectId === 'pack-visible' && i.severity === 'warning')).toBe(false);

    // Sealed pack trigger behind a full-height wall and far from spawns/lights
    const sealedMap = withObjects([
      { id: 'seal-wall', kind: 'obstacle-rect', x: 750, y: 0, width: 20, height: 1200 },
      {
        id: 'pack-hidden',
        kind: 'pack',
        zone: { x: 850, y: 200, width: 80, height: 80 },
        trigger: { x: 820, y: 180, width: 120, height: 120 },
      },
    ]);
    const warn = lintMap(sealedMap).find((i) => i.objectId === 'pack-hidden' && i.severity === 'warning');
    expect(warn?.message).toBe('pack trigger is never visible from spawn or lights');
  });
});

describe('line-of-sight lints (#314)', () => {
  it('flags a light inside a pillar, a blocker that blocks nothing, and too many fog lights', () => {
    const pillar = crypt.objects.find((o) => o.kind === 'decor' && o.decorKind === 'crypt-pillar') as { x: number; y: number };
    const issues = lint(withObjects([
      { id: 'buried', kind: 'light', x: pillar.x, y: pillar.y },
      { id: 'ghost-wall', kind: 'obstacle-rect', x: 300, y: 300, width: 40, height: 10, blocksLoS: false, blocksMove: false },
    ]));
    expect(issues.find((i) => i.objectId === 'buried')?.message).toBe('light is inside a sight blocker');
    expect(issues.find((i) => i.objectId === 'ghost-wall')?.message).toBe('blocks neither sight nor movement');
    const many = Array.from({ length: MAX_FOG_LIGHTS + 1 }, (_, i) => ({ id: `l${i}`, kind: 'light', x: 300 + i * 20, y: 200 }));
    expect(lint(withObjects(many)).some((i) => i.message.startsWith('more than'))).toBe(true);
    expect(lint(withObjects([{ id: 'deco', kind: 'light', x: pillar.x, y: pillar.y, revealsFog: false }])).some((i) => i.objectId === 'deco')).toBe(false);
  });
});
