import { describe, expect, it } from 'vitest';
import { decorBlocksLoS } from '../shared/decor.js';
import { MapFile, toRoomDefinition } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

// #312 map data for line of sight
const crypt = MapFile.parse(ROOM_MAPS.find((m) => m.id === 'crypt-hall-b'));
const withObjects = (objects: unknown[]) => toRoomDefinition(MapFile.parse({ ...crypt, objects: [...crypt.objects, ...objects] }));

describe('line-of-sight map data (#312)', () => {
  it('decor kinds default by height; a placement overrides', () => {
    expect(decorBlocksLoS('crypt-pillar', undefined)).toBe(true);
    expect(decorBlocksLoS('rubble-block', undefined)).toBe(true); // used as walls in the maps
    expect(decorBlocksLoS('crates', undefined)).toBe(false);
    expect(decorBlocksLoS('crates', true)).toBe(true);
    expect(decorBlocksLoS('crypt-pillar', false)).toBe(false);
    expect(decorBlocksLoS('no-such-kind', undefined)).toBe(false);
  });

  it('decor colliders carry blocksLoS: false only for low cover', () => {
    const def = withObjects([
      { id: 'lo', kind: 'decor', decorKind: 'crates', x: 300, y: 300, params: {} },
      { id: 'hi', kind: 'decor', decorKind: 'crates', x: 400, y: 300, params: {}, blocksLoS: true },
    ]);
    expect(def.obstacles.find((o) => o.id === 'lo')?.blocksLoS).toBe(false);
    expect(def.obstacles.find((o) => o.id === 'hi')).not.toHaveProperty('blocksLoS');
    const pillar = crypt.objects.find((o) => o.kind === 'decor' && o.decorKind === 'crypt-pillar')!;
    expect(toRoomDefinition(crypt).obstacles.find((o) => o.id === pillar.id)).not.toHaveProperty('blocksLoS');
  });

  it('obstacles: blocksMove false makes a sight-only blocker; blocksLoS false makes low cover', () => {
    const def = withObjects([
      { id: 'glass', kind: 'obstacle-rect', x: 100, y: 100, width: 40, height: 10, blocksMove: false },
      { id: 'low', kind: 'obstacle-circle', x: 200, y: 200, radius: 20, blocksLoS: false },
    ]);
    expect(def.obstacles.some((o) => o.id === 'glass')).toBe(false);
    expect(def.sightBlockers?.map((o) => o.id)).toEqual(['glass']);
    expect(def.obstacles.find((o) => o.id === 'low')?.blocksLoS).toBe(false);
  });

  it('lights keep id, radius and revealsFog', () => {
    const def = withObjects([
      { id: 'l1', kind: 'light', x: 300, y: 300, radiusPx: 240 },
      { id: 'l2', kind: 'light', x: 500, y: 300, revealsFog: false },
    ]);
    expect(def.arena?.lights?.slice(-2)).toEqual([
      { id: 'l1', x: 300, y: 300, radiusPx: 240 },
      { id: 'l2', x: 500, y: 300, revealsFog: false },
    ]);
    expect(MapFile.safeParse({ ...crypt, objects: [...crypt.objects, { id: 'l3', kind: 'light', x: 1, y: 1, radiusPx: 5 }] }).success).toBe(false);
  });
});
