import { describe, expect, it } from 'vitest';
import { WALL_THICKNESS, editorSightSegments, wallSegment } from '../client/editor/losTools.js';
import { hasSightLine } from '../shared/los.js';
import { MAX_FOG_LIGHTS, lintRoom } from '../shared/mapLint.js';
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
