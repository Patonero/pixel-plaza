import { describe, expect, it } from 'vitest';
import { LAYERS, fitRoom, hitTest, objectBounds, toWorld, zoomAt, type LayerId } from '../client/editor/mapGeometry.js';
import { MapFile } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

const all = new Set<LayerId>(LAYERS.map((l) => l.id));
const plaza = ROOM_MAPS.map((m) => MapFile.parse(m)).find((m) => m.id === 'sunbeam-plaza')!;

describe('map editor geometry (#248)', () => {
  it('picks the smallest visible object under the cursor', () => {
    const prop = plaza.objects.find((o) => o.kind === 'prop')!;
    const b = objectBounds(prop);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const hit = hitTest(plaza.objects, cx, cy, all)!;
    const hb = objectBounds(hit);
    expect(hb.width * hb.height).toBeLessThanOrEqual(b.width * b.height);
    // Hidden layers are ignored
    expect(hitTest(plaza.objects, cx, cy, new Set<LayerId>(['lights']))?.kind ?? null).not.toBe('prop');
    expect(hitTest(plaza.objects, -500, -500, all)).toBeNull();
  });

  it('pack bounds cover zone and trigger', () => {
    const b = objectBounds({ id: 'p', kind: 'pack', zone: { x: 100, y: 100, width: 50, height: 50 }, trigger: { x: 20, y: 300, width: 10, height: 10 } });
    expect(b).toEqual({ x: 20, y: 100, width: 130, height: 210 });
  });

  it('zooms in steps around the cursor and fits the room', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const before = toWorld(cam, 300, 200);
    const zin = zoomAt(cam, 300, 200, true);
    expect(zin.zoom).toBe(1.4);
    const after = toWorld(zin, 300, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(zoomAt({ x: 0, y: 0, zoom: 4 }, 0, 0, true).zoom).toBe(4);
    expect(zoomAt({ x: 0, y: 0, zoom: 0.25 }, 0, 0, false).zoom).toBe(0.25);
    const fit = fitRoom(1200, 800, 600, 600);
    expect(fit.zoom).toBeCloseTo(0.475);
    const centre = toWorld(fit, 300, 300);
    expect(centre.x).toBeCloseTo(600);
    expect(centre.y).toBeCloseTo(400);
  });
});
